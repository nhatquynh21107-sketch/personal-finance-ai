# FinAgent AI — Hệ thống Phân tích & Quản lý Tài chính Cá nhân sử dụng AI Agent

Dự án Web Full-stack xây dựng theo đồ án tốt nghiệp **"Hệ thống phân tích và quản lý tài chính cá nhân sử dụng AI Agent"**.

## 1. Tính năng đã triển khai

1. **Xác thực & Quản lý tài khoản (`/auth`)**: Đăng ký (tự động tạo dữ liệu mẫu 30 ngày), Đăng nhập (JWT), Quên mật khẩu & Đặt lại mật khẩu, Đăng xuất có hộp thoại xác nhận.
2. **Trang chủ — Báo cáo & Thống kê Tài chính Cá nhân**:
   - Lọc theo khoảng ngày (`Ngày bắt đầu` → `Ngày kết thúc`, `Áp dụng`, `Đặt lại`).
   - 3 thẻ KPI: **Tổng số dư**, **Tổng thu nhập**, **Tổng chi tiêu**.
   - Biểu đồ miền kép **Tương quan giữa thu nhập và chi tiêu**, Biểu đồ Donut **Tổng quan tài chính**, **Giao dịch gần đây**, **Chi tiêu theo danh mục**, **Cơ cấu nguồn thu nhập**.
3. **Quản lý Thu nhập & Chi tiêu**:
   - Lọc theo ngày, biểu đồ cột & biểu đồ đường (Recharts).
   - Thêm / Sửa / Xóa giao dịch với bộ chọn biểu tượng (emoji) và xác nhận xóa.
   - Xuất báo cáo Excel `.xlsx` (`Income_details.xlsx`, `Expense_details.xlsx`).
4. **Tin tức & Thị trường Tài chính**:
   - Dải giá chạy ngang (Ticker Strip) gồm cổ phiếu Mỹ (`AAPL`, `GOOGL`, `MSFT`, `NVDA`), cổ phiếu VN (`FPT.VN`, `VCB.VN`, `HPG.VN`, `VNM.VN`, `VHM.VN`, `MWG.VN`, `^VNINDEX`), Crypto (`BTCUSDT`, `ETHUSDT`, `BNBUSDT`) và Hàng hóa (`GC=F`, `CL=F`).
   - Tìm kiếm mã có gợi ý Autocomplete (tối đa 5 mã), biểu đồ giá đa khung thời gian (`1D`, `5D`, `1M`, `3M`, `YTD`, `1Y`, `5Y`) tích hợp **Dự báo TFT 5 ngày (P10–P50–P90)**.
   - **My Watchlist** hỗ trợ đánh sao ưu tiên (đẩy lên đầu) và xóa mã, kèm bảng xếp hạng **Top Tăng VN** & **Top Giảm VN** và cột **Tin tức tài chính mới nhất**.
5. **Trợ lý AI Agent theo kiến trúc Plan-and-Solve (Nút chat nổi góc dưới phải)**:
   - Quy trình 3 bước phát trực tiếp qua **SSE (Server-Sent Events)**: Lập kế hoạch → Tìm kiếm công cụ trong Tool Registry → Thực thi tool & tổng hợp câu trả lời.
   - Hỗ trợ **thực thi hành động thật trên CSDL** (VD: *"Thêm khoản chi 50000 vào danh mục ăn uống cho tôi nhé"*) và tự động cập nhật lại giao diện.
   - Hỗ trợ cả **Gemini API** (`GEMINI_API_KEY`) lẫn chế độ **local-grounded fallback** khi chưa cắm API key.

## 2. Cấu trúc thư mục

```text
personal-finance-ai/
├── backend/
│   ├── app/
│   │   ├── core/          # config.py, database.py, models.py, security.py, responses.py
│   │   ├── modules/
│   │   │   ├── auth/      # JWT Auth, Forgot/Reset Password, Demo Seeder
│   │   │   ├── finance/   # Incomes, Expenses, Dashboard Summary, Excel Export
│   │   │   ├── market/    # Assets, 180D OHLCV, TFT Forecast, News, Watchlist
│   │   │   └── agent/     # Plan-and-Solve AI Agent, Tool Registry, SSE Streaming
│   │   └── main.py
│   ├── migrations/001_schema.sql
│   └── requirements.txt
├── frontend/              # Next.js 15 + React 19 + Tailwind CSS v4 + Recharts
├── tests/test_finagent.py # Automated end-to-end API & AI Agent test suite
├── docker-compose.yml
└── .env.example
```

## 3. Hướng dẫn chạy Local

### Bước 1: Chạy Backend (FastAPI)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8090 --reload
```
*(Tùy chọn: copy `.env.example` thành `.env` và điền `GEMINI_API_KEY` để dùng Gemini trực tiếp.)*

### Bước 2: Chạy Frontend (Next.js)
```bash
cd frontend
npm install
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8090 npm run dev -- -p 3002
```
Mở trình duyệt tại: `http://127.0.0.1:3002`

### Bước 3: Chạy kiểm thử tự động
```bash
backend/.venv/bin/pytest tests/ -v --rootdir=.
```
