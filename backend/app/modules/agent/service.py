from __future__ import annotations

import json
import math
import re
import time
import unicodedata
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any, Callable, Generator

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.models import (
    Asset,
    Conversation,
    Expense,
    Income,
    Message,
    MessageMetadata,
    User,
    WatchlistItem,
)
from app.modules.auth.router import ensure_default_watchlist
from app.modules.market.service import get_asset_detail_data, get_news_feed


@dataclass
class ToolSpec:
    name: str
    description: str
    keywords: list[str]
    mutates: str | None
    fn: Callable[..., dict[str, Any]]


class ToolRegistry:
    """Decorator-based Tool Registry with lightweight lexical-semantic vector search."""

    def __init__(self) -> None:
        self._tools: dict[str, ToolSpec] = {}

    def register(self, name: str, description: str, keywords: list[str], mutates: str | None = None):
        def decorator(fn: Callable[..., dict[str, Any]]):
            self._tools[name] = ToolSpec(
                name=name,
                description=description,
                keywords=keywords,
                mutates=mutates,
                fn=fn,
            )
            return fn

        return decorator

    def list_tools(self) -> list[ToolSpec]:
        return list(self._tools.values())

    def get(self, name: str) -> ToolSpec | None:
        return self._tools.get(name)

    def semantic_search(self, query: str, top_k: int = 3) -> list[tuple[ToolSpec, float]]:
        q_tokens = _tokenize(query)
        scored: list[tuple[ToolSpec, float]] = []
        for spec in self._tools.values():
            doc_tokens = _tokenize(spec.description + " " + " ".join(spec.keywords))
            score = _cosine_similarity(q_tokens, doc_tokens)
            if score > 0:
                scored.append((spec, round(score, 3)))
        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]


def _strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).replace("đ", "d")


def _tokenize(text: str) -> dict[str, float]:
    norm = _strip_accents(text)
    words = re.findall(r"[a-z0-9\.\^=]+", norm)
    tf: dict[str, float] = {}
    for w in words:
        tf[w] = tf.get(w, 0.0) + 1.0
    return tf


def _cosine_similarity(a: dict[str, float], b: dict[str, float]) -> float:
    if not a or not b:
        return 0.0
    dot = sum(v * b.get(k, 0.0) for k, v in a.items())
    na = math.sqrt(sum(v * v for v in a.values()))
    nb = math.sqrt(sum(v * v for v in b.values()))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


registry = ToolRegistry()


# ---------- REGISTERED TOOLS ----------


@registry.register(
    name="add_expense",
    description="Thêm một khoản chi tiêu mới vào sổ chi tiêu cá nhân của người dùng",
    keywords=["them", "chi", "chi tieu", "khoan chi", "mua", "tra tien", "expense", "an uong", "di chuyen"],
    mutates="expenses",
)
def tool_add_expense(
    db: Session,
    user: User,
    category: str,
    amount: float,
    tx_date: date | None = None,
    icon: str = "🛍️",
    note: str | None = None,
) -> dict[str, Any]:
    item = Expense(
        user_id=user.id,
        icon=icon,
        category=category,
        amount=round(amount, 2),
        date=tx_date or date.today(),
        note=note or "Thêm tự động qua AI Agent",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "status": "created",
        "id": item.id,
        "category": item.category,
        "amount": item.amount,
        "date": item.date.isoformat(),
    }


@registry.register(
    name="add_income",
    description="Thêm một khoản thu nhập mới vào sổ thu nhập cá nhân của người dùng",
    keywords=["them", "thu", "thu nhap", "luong", "thuong", "co tuc", "freelance", "income"],
    mutates="incomes",
)
def tool_add_income(
    db: Session,
    user: User,
    source: str,
    amount: float,
    tx_date: date | None = None,
    icon: str = "💰",
    note: str | None = None,
) -> dict[str, Any]:
    item = Income(
        user_id=user.id,
        icon=icon,
        source=source,
        amount=round(amount, 2),
        date=tx_date or date.today(),
        note=note or "Thêm tự động qua AI Agent",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {
        "status": "created",
        "id": item.id,
        "source": item.source,
        "amount": item.amount,
        "date": item.date.isoformat(),
    }


@registry.register(
    name="get_financial_summary",
    description="Thống kê tổng số dư, tổng thu nhập, tổng chi tiêu và cơ cấu chi tiêu trong 30 ngày gần nhất",
    keywords=["tong", "so du", "bao cao", "thong ke", "tinh hinh", "tai chinh", "tiet kiem", "chi bao nhieu", "thu bao nhieu"],
)
def tool_get_financial_summary(db: Session, user: User, days: int = 30) -> dict[str, Any]:
    end_d = date.today()
    start_d = end_d - timedelta(days=days)
    incomes = db.scalars(
        select(Income).where(Income.user_id == user.id, Income.date >= start_d, Income.date <= end_d)
    ).all()
    expenses = db.scalars(
        select(Expense).where(Expense.user_id == user.id, Expense.date >= start_d, Expense.date <= end_d)
    ).all()
    total_income = sum(i.amount for i in incomes)
    total_expense = sum(e.amount for e in expenses)
    by_cat: dict[str, float] = {}
    for e in expenses:
        by_cat[e.category] = by_cat.get(e.category, 0.0) + e.amount
    top_expenses = sorted(by_cat.items(), key=lambda x: x[1], reverse=True)[:4]
    return {
        "period_days": days,
        "total_income": round(total_income, 2),
        "total_expense": round(total_expense, 2),
        "total_balance": round(total_income - total_expense, 2),
        "savings_rate_pct": round(((total_income - total_expense) / total_income) * 100, 1) if total_income > 0 else 0.0,
        "top_expense_categories": [{"category": k, "amount": round(v, 2)} for k, v in top_expenses],
        "income_count": len(incomes),
        "expense_count": len(expenses),
    }


@registry.register(
    name="get_asset_detail",
    description="Tra cứu giá hiện tại, biến động, chỉ số P/E, vốn hóa và hiệu suất của cổ phiếu, crypto hoặc hàng hóa",
    keywords=["co phieu", "gia", "dau tu", "phan tich", "aapl", "apple", "fpt", "vcb", "btc", "bitcoin", "vang", "vnindex", "mwg", "hpg", "vnm", "nvda", "msft", "googl"],
)
def tool_get_asset_detail(db: Session, user: User, symbol: str) -> dict[str, Any]:
    detail = get_asset_detail_data(db, symbol, range_key="1M")
    if not detail:
        return {"error": f"Không tìm thấy dữ liệu cho mã {symbol}."}
    return {
        "symbol": detail["symbol"],
        "name": detail["name"],
        "exchange": detail["exchange"],
        "currency": detail["currency"],
        "current_price": detail["current_price"],
        "change_pct": detail["change_pct"],
        "pe_ratio": detail["pe_ratio"],
        "week_52_high": detail["week_52_high"],
        "week_52_low": detail["week_52_low"],
        "returns": detail["returns"],
        "forecast": detail["forecast"],
    }


@registry.register(
    name="get_market_news",
    description="Lấy các tin tức tài chính, chứng khoán và tiền mã hóa mới nhất theo mã tài sản",
    keywords=["tin tuc", "news", "thi truong", "dien bien", "su kien", "cap nhat"],
)
def tool_get_market_news(db: Session, user: User, symbol: str | None = None) -> dict[str, Any]:
    return {"news": get_news_feed(symbol)[:4]}


@registry.register(
    name="add_to_watchlist",
    description="Thêm mã cổ phiếu hoặc tài sản vào danh sách theo dõi (Watchlist) của người dùng",
    keywords=["theo doi", "watchlist", "luu ma", "quan tam"],
    mutates="watchlist",
)
def tool_add_to_watchlist(db: Session, user: User, symbol: str) -> dict[str, Any]:
    sym = symbol.upper()
    asset = db.get(Asset, sym)
    if not asset:
        return {"error": f"Không tìm thấy mã {sym}."}
    wl = ensure_default_watchlist(db, user.id)
    existing = db.scalar(
        select(WatchlistItem).where(WatchlistItem.watchlist_id == wl.id, WatchlistItem.symbol == sym)
    )
    if not existing:
        db.add(WatchlistItem(watchlist_id=wl.id, symbol=sym, starred=False))
        db.commit()
    return {"status": "added", "symbol": sym, "name": asset.name}


# ---------- NLP PARSERS FOR PLAN-AND-SOLVE ----------

SYMBOL_ALIASES: dict[str, str] = {
    "apple": "AAPL",
    "aapl": "AAPL",
    "google": "GOOGL",
    "alphabet": "GOOGL",
    "googl": "GOOGL",
    "microsoft": "MSFT",
    "msft": "MSFT",
    "nvidia": "NVDA",
    "nvda": "NVDA",
    "fpt": "FPT.VN",
    "fpt.vn": "FPT.VN",
    "vietcombank": "VCB.VN",
    "vcb": "VCB.VN",
    "hoa phat": "HPG.VN",
    "hpg": "HPG.VN",
    "vinamilk": "VNM.VN",
    "vnm": "VNM.VN",
    "vinhomes": "VHM.VN",
    "vhm": "VHM.VN",
    "mwg": "MWG.VN",
    "the gioi di dong": "MWG.VN",
    "vnindex": "^VNINDEX",
    "vn-index": "^VNINDEX",
    "bitcoin": "BTCUSDT",
    "btc": "BTCUSDT",
    "btcusdt": "BTCUSDT",
    "ethereum": "ETHUSDT",
    "eth": "ETHUSDT",
    "bnb": "BNBUSDT",
    "vang": "GC=F",
    "gold": "GC=F",
    "dau": "CL=F",
    "oil": "CL=F",
}


def _parse_vnd_amount(text: str) -> float | None:
    norm = _strip_accents(text)
    # Match patterns like "50000", "50.000", "50,000", "50k", "2.5 trieu", "100 tr"
    m = re.search(r"(\d+(?:[\.,]\d+)?)\s*(ty|ti|trieu|tr|nghin|ngan|k|vnd|d|dong)?\b", norm)
    if not m:
        return None
    raw_num = m.group(1)
    unit = (m.group(2) or "").strip()

    # Handle Vietnamese thousand separators like 50.000 or 1.500.000 when no unit or unit=vnd/d
    if unit in ("", "vnd", "d", "dong") and re.fullmatch(r"\d{1,3}(?:[\.,]\d{3})+", raw_num):
        val = float(raw_num.replace(".", "").replace(",", ""))
    else:
        val = float(raw_num.replace(",", "."))

    if unit in ("ty", "ti"):
        val *= 1_000_000_000
    elif unit in ("trieu", "tr"):
        val *= 1_000_000
    elif unit in ("nghin", "ngan", "k"):
        val *= 1_000
    return val if val > 0 else None


def _extract_category(text: str, default: str = "Khác") -> tuple[str, str]:
    norm = _strip_accents(text)
    mapping = [
        ("an uong", "Ăn uống", "🍜"),
        ("ca phe", "Giải trí & Cà phê", "☕"),
        ("cafe", "Giải trí & Cà phê", "☕"),
        ("di chuyen", "Di chuyển", "🛵"),
        ("xang", "Di chuyển", "⛽"),
        ("grab", "Di chuyển", "🛵"),
        ("thue nha", "Thuê nhà", "🏠"),
        ("dien nuoc", "Điện nước & Internet", "⚡"),
        ("mua sam", "Mua sắm", "🛍️"),
        ("hoc tap", "Học tập", "📚"),
        ("suc khoe", "Sức khỏe", "🏥"),
        ("giai tri", "Giải trí", "🎬"),
        ("luong", "Lương tháng", "💼"),
        ("thuong", "Thưởng", "🎁"),
        ("freelance", "Dự án Freelance", "💻"),
        ("co tuc", "Cổ tức", "📈"),
        ("dau tu", "Lợi nhuận đầu tư", "📈"),
    ]
    for key, label, icon in mapping:
        if key in norm:
            return label, icon

    # Try capturing after "danh muc ..." or "nguon ..."
    m = re.search(r"(?:danh mục|mục|vào|nguồn)\s+([a-zA-ZÀ-ỹ0-9\s]{2,28}?)(?:\s+(?:cho|ngày|giúp|nhé|với|số|là)|[.,!?]|$)", text, re.IGNORECASE)
    if m:
        cleaned = m.group(1).strip()
        if cleaned and not cleaned.isdigit():
            return cleaned.capitalize(), "🧾"
    return default, "🛍️"


def _detect_symbols(text: str) -> list[str]:
    norm = _strip_accents(text)
    found: list[str] = []
    for alias, sym in SYMBOL_ALIASES.items():
        if re.search(rf"\b{re.escape(alias)}\b", norm):
            if sym not in found:
                found.append(sym)
    return found


def build_plan(query: str) -> list[dict[str, Any]]:
    """Stage 1: Plan-and-Solve query decomposition."""
    norm = _strip_accents(query)
    steps: list[dict[str, Any]] = []
    symbols = _detect_symbols(query)

    is_add_expense = any(k in norm for k in ["them khoan chi", "them chi", "ghi chi", "chi tieu", "vua chi", "vua mua"]) and (
        "them" in norm or "ghi" in norm or "vua" in norm or "tao" in norm
    )
    is_add_income = any(k in norm for k in ["them khoan thu", "them thu", "ghi thu", "nhan luong", "thu nhap moi"]) and (
        "them" in norm or "ghi" in norm or "nhan" in norm or "tao" in norm
    )
    is_watchlist_add = ("theo doi" in norm or "watchlist" in norm) and ("them" in norm or "luu" in norm) and bool(symbols)

    if is_add_expense:
        amt = _parse_vnd_amount(query)
        cat, icon = _extract_category(query, default="Ăn uống")
        if amt:
            steps.append(
                {
                    "subquestion": f"Ghi nhận khoản chi {amt:,.0f} VND vào danh mục '{cat}'",
                    "tool": "add_expense",
                    "args": {"category": cat, "amount": amt, "icon": icon},
                }
            )

    if is_add_income:
        amt = _parse_vnd_amount(query)
        src, icon = _extract_category(query, default="Thu nhập khác")
        if amt:
            steps.append(
                {
                    "subquestion": f"Ghi nhận khoản thu {amt:,.0f} VND từ nguồn '{src}'",
                    "tool": "add_income",
                    "args": {"source": src, "amount": amt, "icon": icon},
                }
            )

    if is_watchlist_add:
        for sym in symbols[:2]:
            steps.append(
                {
                    "subquestion": f"Thêm mã {sym} vào danh sách theo dõi",
                    "tool": "add_to_watchlist",
                    "args": {"symbol": sym},
                }
            )

    if symbols and not is_watchlist_add:
        for sym in symbols[:2]:
            steps.append(
                {
                    "subquestion": f"Phân tích dữ liệu giá, chỉ số cơ bản và dự báo 5 ngày của {sym}",
                    "tool": "get_asset_detail",
                    "args": {"symbol": sym},
                }
            )
        steps.append(
            {
                "subquestion": f"Cập nhật tin tức thị trường liên quan đến {symbols[0]}",
                "tool": "get_market_news",
                "args": {"symbol": symbols[0]},
            }
        )

    asks_finance_summary = any(
        k in norm
        for k in [
            "tong quan",
            "so du",
            "bao cao",
            "thong ke",
            "tinh hinh tai chinh",
            "chi bao nhieu",
            "thu bao nhieu",
            "tiet kiem",
            "nen dau tu",
            "co nen mua",
        ]
    )
    if asks_finance_summary or not steps:
        steps.append(
            {
                "subquestion": "Tổng hợp tình hình thu nhập, chi tiêu và số dư 30 ngày gần nhất",
                "tool": "get_financial_summary",
                "args": {"days": 30},
            }
        )
        if any(k in norm for k in ["tin tuc", "thi truong", "news"]) and not symbols:
            steps.append(
                {
                    "subquestion": "Lấy tin tức tài chính nổi bật mới nhất",
                    "tool": "get_market_news",
                    "args": {},
                }
            )

    return steps


def _format_vnd(amount: float) -> str:
    return f"{amount:,.0f} ₫".replace(",", ".")


def _synthesize_with_gemini(query: str, tool_outputs: list[dict[str, Any]], model_name: str) -> str | None:
    settings = get_settings()
    if not settings.gemini_api_key:
        return None
    try:
        from google import genai  # type: ignore

        client = genai.Client(api_key=settings.gemini_api_key)
        prompt = (
            "Bạn là Trợ lý Tài chính Cá nhân AI (Plan-and-Solve AI Agent) chuyên nghiệp, trả lời bằng tiếng Việt rõ ràng, ngắn gọn, có số liệu cụ thể.\n"
            "Không bịa số liệu ngoài kết quả công cụ bên dưới. Nếu là câu hỏi đầu tư, luôn đưa ra phân tích cân bằng (cơ hội, rủi ro, phân bổ vốn) và lưu ý đây chỉ là thông tin tham khảo.\n\n"
            f"Câu hỏi người dùng: {query}\n\n"
            f"Kết quả thực thi các công cụ:\n{json.dumps(tool_outputs, ensure_ascii=False, indent=2)}"
        )
        models_to_try = [model_name] + [m for m in settings.gemini_models if m != model_name]
        for m in models_to_try:
            try:
                resp = client.models.generate_content(model=m, contents=prompt)
                if resp and getattr(resp, "text", None):
                    return resp.text.strip()
            except Exception:
                continue
    except Exception:
        return None
    return None


def _synthesize_fallback(query: str, tool_outputs: list[dict[str, Any]]) -> str:
    parts: list[str] = []
    for item in tool_outputs:
        tool = item["tool"]
        res = item["result"]

        if tool == "add_expense" and res.get("status") == "created":
            parts.append(
                f"Đã thêm thành công khoản chi **{_format_vnd(res['amount'])}** vào danh mục **{res['category']}** (ngày {res['date']}). Dữ liệu trên bảng điều khiển và mục Chi tiêu đã được cập nhật."
            )
        elif tool == "add_income" and res.get("status") == "created":
            parts.append(
                f"Đã thêm thành công khoản thu nhập **{_format_vnd(res['amount'])}** từ nguồn **{res['source']}** (ngày {res['date']}). Dữ liệu trên bảng điều khiển và mục Thu nhập đã được cập nhật."
            )
        elif tool == "add_to_watchlist" and res.get("status") == "added":
            parts.append(f"Đã thêm **{res['symbol']} ({res['name']})** vào Danh sách theo dõi (Watchlist) của bạn.")
        elif tool == "get_asset_detail" and not res.get("error"):
            fc = res.get("forecast", {})
            unit = res.get("currency", "USD")
            price_str = f"{res['current_price']:,.2f} {unit}"
            sign = "+" if res["change_pct"] >= 0 else ""
            ret = res.get("returns", {})
            fc_pts = fc.get("points", [])
            fc_line = ""
            if fc_pts:
                last_pt = fc_pts[-1]
                fc_line = (
                    f"\n- **Dự báo 5 ngày (TFT Quantile):** Trung vị P50 đạt **{last_pt['p50']:,.2f} {unit}** "
                    f"(biên độ P10–P90: {last_pt['p10']:,.2f} – {last_pt['p90']:,.2f}), "
                    f"xu hướng **{fc.get('signal')}** ({fc.get('expected_return_pct'):+.2f}%)."
                )
            pe_line = f" | P/E: **{res['pe_ratio']}**" if res.get("pe_ratio") else ""
            parts.append(
                f"### Phân tích {res['symbol']} — {res['name']} ({res['exchange']})\n"
                f"- **Giá hiện tại:** **{price_str}** ({sign}{res['change_pct']}%){pe_line}\n"
                f"- **Biên độ 52 tuần:** {res['week_52_low']:,.2f} – {res['week_52_high']:,.2f} {unit}\n"
                f"- **Hiệu suất:** 1 tháng `{ret.get('1M', 0):+.2f}%` | 3 tháng `{ret.get('3M', 0):+.2f}%` | 1 năm `{ret.get('1Y', 0):+.2f}%`"
                f"{fc_line}"
            )
        elif tool == "get_market_news" and res.get("news"):
            news_lines = "\n".join(
                f"- **{n['title']}** *({n['source']} • {n['published_ago']})*" for n in res["news"][:3]
            )
            parts.append(f"### Tin tức thị trường liên quan\n{news_lines}")
        elif tool == "get_financial_summary":
            top_cats = ", ".join(
                f"{c['category']} ({_format_vnd(c['amount'])})" for c in res.get("top_expense_categories", [])[:3]
            )
            parts.append(
                f"### Tổng quan tài chính cá nhân ({res['period_days']} ngày gần nhất)\n"
                f"- **Tổng thu nhập:** {_format_vnd(res['total_income'])} ({res['income_count']} giao dịch)\n"
                f"- **Tổng chi tiêu:** {_format_vnd(res['total_expense'])} ({res['expense_count']} giao dịch)\n"
                f"- **Số dư ròng:** **{_format_vnd(res['total_balance'])}** (tỷ lệ tiết kiệm `{res['savings_rate_pct']}%`)"
                + (f"\n- **Nhóm chi lớn nhất:** {top_cats}" if top_cats else "")
            )

    if any(k in _strip_accents(query) for k in ["nen dau tu", "co nen mua"]):
        parts.append(
            "### Gợi ý quản trị rủi ro\n"
            "- Chỉ nên phân bổ phần vốn nhàn rỗi sau khi đã giữ quỹ dự phòng 3–6 tháng chi tiêu.\n"
            "- Nên giải ngân từng phần (DCA) thay vì tất tay một thời điểm để giảm rủi ro biến động ngắn hạn.\n"
            "- *Lưu ý: Phân tích từ AI Agent chỉ mang tính chất tham khảo, không phải khuyến nghị đầu tư bắt buộc.*"
        )

    return "\n\n".join(parts) if parts else "Tôi đã tiếp nhận yêu cầu của bạn. Bạn có thể yêu cầu thêm thu/chi, xem báo cáo tài chính hoặc phân tích mã cổ phiếu/crypto cụ thể."


def run_plan_and_solve_stream(
    db: Session,
    user: User,
    conversation: Conversation,
    user_query: str,
    model_name: str,
) -> Generator[str, None, None]:
    """
    Execute the 3-stage Plan-and-Solve AI Agent pipeline and yield SSE events:
      - event: step   -> planning / tool_search / tool_call / tool_result
      - event: token  -> streamed assistant answer chunks
      - event: done   -> final metadata & mutated_entities
    """
    t0 = time.perf_counter()

    # Persist user message immediately
    user_msg = Message(conversation_id=conversation.id, role="user", content=user_query)
    db.add(user_msg)
    if conversation.title == "Cuộc trò chuyện mới":
        conversation.title = user_query.strip()[:60]
    conversation.model_name = model_name
    db.commit()

    def _sse(event: str, data: dict[str, Any]) -> str:
        return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    # Stage 1: Planning
    plan = build_plan(user_query)
    yield _sse(
        "step",
        {
            "stage": "planning",
            "label": f"Đang lập kế hoạch ({len(plan)} bước xử lý)",
            "subquestions": [p["subquestion"] for p in plan],
        },
    )

    # Stage 2: Semantic Tool Search + Execution
    matched_candidates = registry.semantic_search(user_query, top_k=3)
    yield _sse(
        "step",
        {
            "stage": "tool_search",
            "label": "Đang tìm kiếm công cụ phù hợp trong Tool Registry",
            "candidates": [{"name": spec.name, "score": sc} for spec, sc in matched_candidates],
        },
    )

    tool_outputs: list[dict[str, Any]] = []
    tools_used: list[str] = []
    mutated_entities: list[str] = []

    for step in plan:
        tool_name = step["tool"]
        spec = registry.get(tool_name)
        if not spec:
            continue
        yield _sse(
            "step",
            {
                "stage": "tool_call",
                "label": f"Đang thực thi `{tool_name}`: {step['subquestion']}",
                "tool": tool_name,
            },
        )
        result = spec.fn(db=db, user=user, **step.get("args", {}))
        tools_used.append(tool_name)
        if spec.mutates and spec.mutates not in mutated_entities and not result.get("error"):
            mutated_entities.append(spec.mutates)
        tool_outputs.append({"tool": tool_name, "subquestion": step["subquestion"], "result": result})
        yield _sse(
            "step",
            {
                "stage": "tool_result",
                "label": f"Hoàn tất `{tool_name}`",
                "tool": tool_name,
            },
        )

    # Stage 3: Synthesis & Token Streaming
    answer = _synthesize_with_gemini(user_query, tool_outputs, model_name)
    used_model = model_name if answer else f"{model_name} (local-grounded)"
    if not answer:
        answer = _synthesize_fallback(user_query, tool_outputs)

    # Stream in clean chunks
    chunk_size = 48
    for idx in range(0, len(answer), chunk_size):
        yield _sse("token", {"chunk": answer[idx : idx + chunk_size]})

    elapsed_ms = int((time.perf_counter() - t0) * 1000)
    est_tokens = max(1, (len(user_query) + len(answer)) // 4)

    assistant_msg = Message(conversation_id=conversation.id, role="assistant", content=answer)
    db.add(assistant_msg)
    db.flush()
    db.add(
        MessageMetadata(
            message_id=assistant_msg.id,
            model=used_model,
            tokens=est_tokens,
            response_time_ms=elapsed_ms,
            tools_used=tools_used,
            plan_steps=plan,
            mutated_entities=mutated_entities,
        )
    )
    db.commit()

    yield _sse(
        "done",
        {
            "message_id": assistant_msg.id,
            "conversation_id": conversation.id,
            "conversation_title": conversation.title,
            "model": used_model,
            "tokens": est_tokens,
            "response_time_ms": elapsed_ms,
            "tools_used": tools_used,
            "mutated_entities": mutated_entities,
        },
    )
