from __future__ import annotations

import os
import sys
from datetime import date
from pathlib import Path

# Point tests at an isolated SQLite DB before importing app modules
ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
TEST_DB = ROOT_DIR / "tests" / "test_finagent.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB}"
os.environ["GEMINI_API_KEY"] = ""  # Deterministic local-grounded mode in CI
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_full_personal_finance_ai_flow():
    with TestClient(app) as client:
        # 1. Health check
        r = client.get("/api/v1/health")
        assert r.status_code == 200
        assert r.json()["ok"] is True

        # 2. Register + Login + Forgot/Reset Password
        reg = client.post(
            "/api/v1/auth/register",
            json={
                "full_name": "Trần Hữu Ngọc",
                "email": "ngoc@example.com",
                "password": "Password123!",
            },
        )
        assert reg.status_code == 200, reg.text
        token = reg.json()["data"]["access_token"]
        headers = _auth_header(token)

        forgot = client.post("/api/v1/auth/forgot-password", json={"email": "ngoc@example.com"})
        assert forgot.status_code == 200
        reset_token = forgot.json()["data"]["demo_reset_token"]

        reset = client.post(
            "/api/v1/auth/reset-password",
            json={
                "email": "ngoc@example.com",
                "reset_token": reset_token,
                "new_password": "NewPassword123!",
            },
        )
        assert reset.status_code == 200

        login = client.post(
            "/api/v1/auth/login",
            json={"email": "ngoc@example.com", "password": "NewPassword123!"},
        )
        assert login.status_code == 200
        headers = _auth_header(login.json()["data"]["access_token"])

        # 3. Income & Expense CRUD + Validation + Excel Export
        today = date.today().isoformat()
        inc = client.post(
            "/api/v1/incomes",
            headers=headers,
            json={"icon": "💼", "source": "Lương tháng", "amount": 20000000, "date": today},
        )
        assert inc.status_code == 200
        inc_id = inc.json()["data"]["id"]

        upd_inc = client.put(
            f"/api/v1/incomes/{inc_id}",
            headers=headers,
            json={"amount": 22000000},
        )
        assert upd_inc.status_code == 200
        assert upd_inc.json()["data"]["amount"] == 22000000

        exp = client.post(
            "/api/v1/expenses",
            headers=headers,
            json={"icon": "🏠", "category": "Thuê nhà", "amount": 5000000, "date": today},
        )
        assert exp.status_code == 200

        # Invalid date range check
        bad_range = client.get(
            "/api/v1/incomes?start_date=2026-12-31&end_date=2026-01-01",
            headers=headers,
        )
        assert bad_range.status_code == 400

        # Excel export check
        xlsx_resp = client.get("/api/v1/incomes/export", headers=headers)
        assert xlsx_resp.status_code == 200
        assert "spreadsheetml" in xlsx_resp.headers["content-type"]
        assert xlsx_resp.content[:2] == b"PK"  # Valid ZIP/XLSX magic bytes

        # 4. Dashboard summary aggregation
        dash = client.get("/api/v1/dashboard/summary", headers=headers)
        assert dash.status_code == 200
        ddata = dash.json()["data"]
        assert ddata["total_income"] == 22000000
        assert ddata["total_expense"] == 5000000
        assert ddata["total_balance"] == 17000000

        # 5. Market & TFT Forecast + Watchlist Star Priority
        search = client.get("/api/v1/market/search?q=FPT")
        assert search.status_code == 200
        assert any(a["symbol"] == "FPT.VN" for a in search.json()["data"])

        detail = client.get("/api/v1/market/assets/AAPL?range=1M")
        assert detail.status_code == 200
        assert len(detail.json()["data"]["forecast"]["points"]) == 5

        w1 = client.post("/api/v1/watchlist", headers=headers, json={"symbol": "AAPL"})
        w2 = client.post("/api/v1/watchlist", headers=headers, json={"symbol": "FPT.VN"})
        assert w1.status_code == 200 and w2.status_code == 200
        fpt_wl_id = w2.json()["data"]["id"]

        star = client.patch(
            f"/api/v1/watchlist/{fpt_wl_id}/star",
            headers=headers,
            json={"starred": True},
        )
        assert star.status_code == 200

        wl_list = client.get("/api/v1/watchlist", headers=headers).json()["data"]["items"]
        assert wl_list[0]["symbol"] == "FPT.VN"
        assert wl_list[0]["starred"] is True

        # 6. Plan-and-Solve AI Agent SSE + Real DB Mutation
        conv = client.post("/api/v1/agent/conversations", headers=headers, json={})
        assert conv.status_code == 200
        conv_id = conv.json()["data"]["id"]

        sse = client.post(
            f"/api/v1/agent/conversations/{conv_id}/chat",
            headers=headers,
            json={"message": "thêm khoản chi 50000 vào danh mục ăn uống cho tôi nhé"},
        )
        assert sse.status_code == 200
        assert "event: step" in sse.text
        assert "add_expense" in sse.text
        assert "event: done" in sse.text

        # Confirm the AI Agent actually wrote the 50,000 VND expense into the database!
        dash_after = client.get("/api/v1/dashboard/summary", headers=headers).json()["data"]
        assert dash_after["total_expense"] == 5050000
        assert dash_after["total_balance"] == 16950000

        # Test investment analysis query via AI Agent
        sse_invest = client.post(
            f"/api/v1/agent/conversations/{conv_id}/chat",
            headers=headers,
            json={"message": "tôi nên đầu tư 100 triệu vào cổ phiếu Apple không?"},
        )
        assert sse_invest.status_code == 200
        assert "AAPL" in sse_invest.text
        assert "get_asset_detail" in sse_invest.text

        # Verify persisted messages + metadata
        msgs = client.get(f"/api/v1/agent/conversations/{conv_id}/messages", headers=headers).json()["data"]
        assert len(msgs) == 4
        assert "add_expense" in msgs[1]["metadata"]["tools_used"]
