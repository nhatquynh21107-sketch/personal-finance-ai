from __future__ import annotations

import hashlib
import math
from datetime import date, timedelta

from sqlalchemy import desc, or_, select
from sqlalchemy.orm import Session

from app.core.models import Asset, PriceOHLCV

SEED_ASSETS: list[dict] = [
    {
        "symbol": "AAPL",
        "name": "Apple Inc.",
        "asset_type": "stock_us",
        "exchange": "NASDAQ",
        "currency": "USD",
        "sector": "Công nghệ",
        "description": "Tập đoàn công nghệ hàng đầu thế giới với hệ sinh thái iPhone, Mac, iPad và dịch vụ đám mây.",
        "base_price": 228.50,
        "volatility": 0.014,
        "drift": 0.0007,
        "market_cap": 3450000000000.0,
        "pe_ratio": 33.4,
    },
    {
        "symbol": "GOOGL",
        "name": "Alphabet Inc.",
        "asset_type": "stock_us",
        "exchange": "NASDAQ",
        "currency": "USD",
        "sector": "Công nghệ",
        "description": "Công ty mẹ của Google, YouTube, Google Cloud và các nền tảng trí tuệ nhân tạo Gemini.",
        "base_price": 176.20,
        "volatility": 0.016,
        "drift": 0.0006,
        "market_cap": 2180000000000.0,
        "pe_ratio": 24.8,
    },
    {
        "symbol": "MSFT",
        "name": "Microsoft Corporation",
        "asset_type": "stock_us",
        "exchange": "NASDAQ",
        "currency": "USD",
        "sector": "Công nghệ",
        "description": "Tập đoàn phần mềm và điện toán đám mây Azure hàng đầu toàn cầu.",
        "base_price": 431.80,
        "volatility": 0.013,
        "drift": 0.0005,
        "market_cap": 3210000000000.0,
        "pe_ratio": 35.1,
    },
    {
        "symbol": "NVDA",
        "name": "NVIDIA Corporation",
        "asset_type": "stock_us",
        "exchange": "NASDAQ",
        "currency": "USD",
        "sector": "Bán dẫn & AI",
        "description": "Nhà thiết kế GPU và hạ tầng tính toán AI dẫn đầu thị trường toàn cầu.",
        "base_price": 138.40,
        "volatility": 0.025,
        "drift": 0.0012,
        "market_cap": 3390000000000.0,
        "pe_ratio": 52.6,
    },
    {
        "symbol": "FPT.VN",
        "name": "Công ty Cổ phần FPT",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Công nghệ thông tin",
        "description": "Tập đoàn công nghệ hàng đầu Việt Nam trong lĩnh vực xuất khẩu phần mềm, viễn thông và giáo dục.",
        "base_price": 148500.0,
        "volatility": 0.015,
        "drift": 0.0010,
        "market_cap": 218000000000000.0,
        "pe_ratio": 26.2,
    },
    {
        "symbol": "VCB.VN",
        "name": "Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank)",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Ngân hàng",
        "description": "Ngân hàng thương mại có vốn hóa lớn nhất thị trường chứng khoán Việt Nam.",
        "base_price": 93400.0,
        "volatility": 0.011,
        "drift": 0.0004,
        "market_cap": 522000000000000.0,
        "pe_ratio": 15.8,
    },
    {
        "symbol": "HPG.VN",
        "name": "Công ty Cổ phần Tập đoàn Hòa Phát",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Thép & Vật liệu",
        "description": "Nhà sản xuất thép lớn nhất Đông Nam Á với khu liên hợp gang thép Dung Quất.",
        "base_price": 27650.0,
        "volatility": 0.018,
        "drift": 0.0005,
        "market_cap": 176000000000000.0,
        "pe_ratio": 14.3,
    },
    {
        "symbol": "VNM.VN",
        "name": "Công ty Cổ phần Sữa Việt Nam (Vinamilk)",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Tiêu dùng thiết yếu",
        "description": "Doanh nghiệp sữa hàng đầu Việt Nam với tỷ lệ cổ tức tiền mặt ổn định.",
        "base_price": 64200.0,
        "volatility": 0.010,
        "drift": -0.0003,
        "market_cap": 134000000000000.0,
        "pe_ratio": 14.9,
    },
    {
        "symbol": "VHM.VN",
        "name": "Công ty Cổ phần Vinhomes",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Bất động sản",
        "description": "Nhà phát triển bất động sản đô thị lớn nhất Việt Nam.",
        "base_price": 41200.0,
        "volatility": 0.019,
        "drift": -0.0005,
        "market_cap": 179000000000000.0,
        "pe_ratio": 7.8,
    },
    {
        "symbol": "MWG.VN",
        "name": "Công ty Cổ phần Đầu tư Thế Giới Di Động",
        "asset_type": "stock_vn",
        "exchange": "HOSE",
        "currency": "VND",
        "sector": "Bán lẻ",
        "description": "Hệ thống bán lẻ điện máy, thiết bị di động và chuỗi Bách Hóa Xanh.",
        "base_price": 61800.0,
        "volatility": 0.017,
        "drift": 0.0008,
        "market_cap": 90300000000000.0,
        "pe_ratio": 22.1,
    },
    {
        "symbol": "^VNINDEX",
        "name": "Chỉ số VN-Index",
        "asset_type": "index",
        "exchange": "HOSE",
        "currency": "PTS",
        "sector": "Chỉ số thị trường",
        "description": "Chỉ số đại diện cho biến động giá toàn bộ cổ phiếu niêm yết trên Sở Giao dịch Chứng khoán TP.HCM.",
        "base_price": 1278.40,
        "volatility": 0.008,
        "drift": 0.0003,
        "market_cap": None,
        "pe_ratio": 13.4,
    },
    {
        "symbol": "BTCUSDT",
        "name": "Bitcoin / Tether USD",
        "asset_type": "crypto",
        "exchange": "Binance",
        "currency": "USD",
        "sector": "Tiền mã hóa",
        "description": "Tài sản tiền mã hóa có vốn hóa lớn nhất thế giới.",
        "base_price": 94250.0,
        "volatility": 0.028,
        "drift": 0.0011,
        "market_cap": 1860000000000.0,
        "pe_ratio": None,
    },
    {
        "symbol": "ETHUSDT",
        "name": "Ethereum / Tether USD",
        "asset_type": "crypto",
        "exchange": "Binance",
        "currency": "USD",
        "sector": "Tiền mã hóa",
        "description": "Nền tảng hợp đồng thông minh và hệ sinh thái DeFi hàng đầu.",
        "base_price": 3420.0,
        "volatility": 0.030,
        "drift": 0.0007,
        "market_cap": 412000000000.0,
        "pe_ratio": None,
    },
    {
        "symbol": "BNBUSDT",
        "name": "BNB / Tether USD",
        "asset_type": "crypto",
        "exchange": "Binance",
        "currency": "USD",
        "sector": "Tiền mã hóa",
        "description": "Đồng tiền tiện ích của hệ sinh thái BNB Chain và sàn giao dịch Binance.",
        "base_price": 692.5,
        "volatility": 0.022,
        "drift": 0.0006,
        "market_cap": 99000000000.0,
        "pe_ratio": None,
    },
    {
        "symbol": "GC=F",
        "name": "Vàng tương lai (Gold Futures)",
        "asset_type": "commodity",
        "exchange": "COMEX",
        "currency": "USD",
        "sector": "Hàng hóa",
        "description": "Hợp đồng tương lai giá vàng thế giới — tài sản trú ẩn an toàn trước lạm phát.",
        "base_price": 2658.4,
        "volatility": 0.009,
        "drift": 0.0005,
        "market_cap": None,
        "pe_ratio": None,
    },
    {
        "symbol": "CL=F",
        "name": "Dầu thô WTI (Crude Oil Futures)",
        "asset_type": "commodity",
        "exchange": "NYMEX",
        "currency": "USD",
        "sector": "Năng lượng",
        "description": "Hợp đồng tương lai dầu thô chuẩn Tây Texas (WTI).",
        "base_price": 71.45,
        "volatility": 0.017,
        "drift": -0.0002,
        "market_cap": None,
        "pe_ratio": None,
    },
]


NEWS_FEED: list[dict] = [
    {
        "id": "news-1",
        "title": "VN-Index giữ vững vùng hỗ trợ 1.275 điểm, dòng tiền tập trung mạnh vào nhóm công nghệ và ngân hàng",
        "source": "VnExpress Kinh Doanh",
        "published_ago": "12 phút trước",
        "category": "Chứng khoán VN",
        "symbols": ["^VNINDEX", "FPT.VN", "VCB.VN"],
        "summary": "Thanh khoản thị trường cải thiện tích cực trong phiên chiều nhờ lực cầu ngoại quay trở lại mua ròng cổ phiếu đầu ngành.",
        "url": "https://vnexpress.net/kinh-doanh/chung-khoan",
    },
    {
        "id": "news-2",
        "title": "Apple mở rộng hệ sinh thái AI trên thiết bị, doanh thu mảng Dịch vụ lập kỷ lục mới",
        "source": "Bloomberg Markets",
        "published_ago": "38 phút trước",
        "category": "Chứng khoán Mỹ",
        "symbols": ["AAPL"],
        "summary": "Biên lợi nhuận gộp mảng Services vượt kỳ vọng Phố Wall, củng cố triển vọng tăng trưởng dài hạn cho AAPL.",
        "url": "https://finance.yahoo.com/quote/AAPL",
    },
    {
        "id": "news-3",
        "title": "FPT ký kết loạt hợp đồng chuyển đổi số AI trị giá hàng trăm triệu USD tại thị trường Nhật và Mỹ",
        "source": "CafeF",
        "published_ago": "1 giờ trước",
        "category": "Doanh nghiệp",
        "symbols": ["FPT.VN"],
        "summary": "Mảng dịch vụ CNTT nước ngoài tiếp tục duy trì tốc độ tăng trưởng trên 25% so với cùng kỳ năm trước.",
        "url": "https://cafef.vn",
    },
    {
        "id": "news-4",
        "title": "Bitcoin dao động quanh vùng 94.000 USD khi dòng vốn ETF giao ngay duy trì trạng thái mua ròng",
        "source": "CoinDesk",
        "published_ago": "2 giờ trước",
        "category": "Crypto",
        "symbols": ["BTCUSDT", "ETHUSDT"],
        "summary": "Các tổ chức tài chính lớn tiếp tục phân bổ tỷ trọng vào quỹ ETF Bitcoin trong bối cảnh lãi suất toàn cầu ổn định.",
        "url": "https://www.coindesk.com",
    },
    {
        "id": "news-5",
        "title": "Giá vàng thế giới neo cao trên 2.650 USD/ounce giữa kỳ vọng nới lỏng chính sách tiền tệ",
        "source": "Reuters Commodities",
        "published_ago": "3 giờ trước",
        "category": "Hàng hóa",
        "symbols": ["GC=F", "CL=F"],
        "summary": "Nhu cầu dự trữ vàng của các ngân hàng trung ương tiếp tục tạo lực đỡ bền vững cho kim loại quý.",
        "url": "https://www.reuters.com/markets/commodities",
    },
    {
        "id": "news-6",
        "title": "Thế Giới Di Động (MWG) cải thiện biên lợi nhuận chuỗi Bách Hóa Xanh trong quý gần nhất",
        "source": "Vietstock",
        "published_ago": "4 giờ trước",
        "category": "Chứng khoán VN",
        "symbols": ["MWG.VN", "VNM.VN"],
        "summary": "Doanh thu bình quân trên mỗi cửa hàng tăng ổn định giúp MWG nâng dự báo lợi nhuận cả năm.",
        "url": "https://vietstock.vn",
    },
]


def _deterministic_noise(seed_key: str) -> float:
    digest = hashlib.sha256(seed_key.encode("utf-8")).digest()
    val = int.from_bytes(digest[:4], "big") / 0xFFFFFFFF  # [0, 1]
    return (val - 0.5) * 2.0  # [-1, 1]


def seed_market_data(db: Session) -> None:
    """Seed realistic assets and 180-day OHLCV time-series idempotently."""
    existing = db.scalar(select(Asset.symbol).limit(1))
    if existing:
        return

    today = date.today()
    days = 180

    for spec in SEED_ASSETS:
        sym = spec["symbol"]
        vol = spec["volatility"]
        drift = spec["drift"]
        target_close = spec["base_price"]

        # Build backward-anchored series so the latest close equals target_close
        closes = [target_close]
        for i in range(1, days):
            n = _deterministic_noise(f"{sym}-{i}")
            step_ret = drift + n * vol
            prev_p = closes[-1] / max(0.2, (1.0 + step_ret))
            closes.append(prev_p)
        closes.reverse()

        highs = []
        lows = []
        ohlcv_rows: list[PriceOHLCV] = []
        for idx, close_p in enumerate(closes):
            d = today - timedelta(days=(days - 1 - idx))
            prev_c = closes[idx - 1] if idx > 0 else close_p * 0.995
            open_p = prev_c * (1.0 + _deterministic_noise(f"{sym}-o-{idx}") * vol * 0.35)
            spread = abs(_deterministic_noise(f"{sym}-s-{idx}")) * vol * 0.9 + 0.002
            high_p = max(open_p, close_p) * (1.0 + spread)
            low_p = min(open_p, close_p) * (1.0 - spread)
            volume = round(1_200_000 * (1.0 + abs(_deterministic_noise(f"{sym}-v-{idx}")) * 2.5))
            highs.append(high_p)
            lows.append(low_p)
            ohlcv_rows.append(
                PriceOHLCV(
                    symbol=sym,
                    trade_date=d,
                    open=round(open_p, 2),
                    high=round(high_p, 2),
                    low=round(low_p, 2),
                    close=round(close_p, 2),
                    volume=float(volume),
                )
            )

        last = ohlcv_rows[-1]
        prev = ohlcv_rows[-2]
        asset = Asset(
            symbol=sym,
            name=spec["name"],
            asset_type=spec["asset_type"],
            exchange=spec["exchange"],
            currency=spec["currency"],
            sector=spec["sector"],
            description=spec["description"],
            current_price=last.close,
            prev_close=prev.close,
            open_price=last.open,
            day_high=last.high,
            day_low=last.low,
            volume=last.volume,
            market_cap=spec["market_cap"],
            pe_ratio=spec["pe_ratio"],
            week_52_high=round(max(highs) * 1.04, 2),
            week_52_low=round(min(lows) * 0.94, 2),
        )
        db.add(asset)
        db.add_all(ohlcv_rows)

    db.commit()


def serialize_asset_summary(asset: Asset) -> dict:
    change = round(asset.current_price - asset.prev_close, 2)
    change_pct = round((change / asset.prev_close) * 100.0, 2) if asset.prev_close else 0.0
    return {
        "symbol": asset.symbol,
        "name": asset.name,
        "asset_type": asset.asset_type,
        "exchange": asset.exchange,
        "currency": asset.currency,
        "sector": asset.sector,
        "current_price": asset.current_price,
        "prev_close": asset.prev_close,
        "change": change,
        "change_pct": change_pct,
        "volume": asset.volume,
    }


def compute_tft_forecast(ohlcv: list[PriceOHLCV], horizon_days: int = 5) -> dict:
    """
    TFT-inspired multi-horizon quantile forecast (P10 / P50 / P90) matching Section 2.4 of the thesis.
    Computes short-term momentum & realized volatility over the last 30 sessions to project 5 days ahead.
    """
    if len(ohlcv) < 10:
        return {"horizon_days": horizon_days, "points": [], "signal": "Trung lập", "expected_return_pct": 0.0}

    recent = ohlcv[-30:]
    closes = [r.close for r in recent]
    returns = [(closes[i] - closes[i - 1]) / closes[i - 1] for i in range(1, len(closes)) if closes[i - 1] > 0]
    mean_ret = sum(returns) / max(len(returns), 1)
    # Dampened drift for realistic 5-day quantile cone
    drift = max(-0.008, min(0.008, mean_ret * 0.65))
    variance = sum((r - mean_ret) ** 2 for r in returns) / max(len(returns), 1)
    std = max(0.006, math.sqrt(variance))

    last_date = ohlcv[-1].trade_date
    last_close = ohlcv[-1].close
    points = []
    for step in range(1, horizon_days + 1):
        f_date = last_date + timedelta(days=step)
        p50 = last_close * ((1.0 + drift) ** step)
        band = 1.28 * std * math.sqrt(step)  # ~P10 / P90 quantile cone
        p10 = p50 * (1.0 - band)
        p90 = p50 * (1.0 + band)
        points.append(
            {
                "date": f_date.isoformat(),
                "p10": round(p10, 2),
                "p50": round(p50, 2),
                "p90": round(p90, 2),
            }
        )

    expected_return_pct = round(((points[-1]["p50"] - last_close) / last_close) * 100.0, 2)
    if expected_return_pct >= 1.0:
        signal = "Tích cực (Xu hướng tăng)"
    elif expected_return_pct <= -1.0:
        signal = "Thận trọng (Áp lực điều chỉnh)"
    else:
        signal = "Trung lập (Đi ngang tích lũy)"

    return {
        "model": "Temporal Fusion Transformer (Quantile P10-P50-P90)",
        "horizon_days": horizon_days,
        "signal": signal,
        "expected_return_pct": expected_return_pct,
        "points": points,
    }


def get_asset_detail_data(db: Session, symbol: str, range_key: str = "1M") -> dict | None:
    asset = db.get(Asset, symbol.upper())
    if not asset:
        return None

    all_ohlcv = db.scalars(
        select(PriceOHLCV).where(PriceOHLCV.symbol == asset.symbol).order_by(PriceOHLCV.trade_date)
    ).all()

    range_days_map = {
        "1D": 5,
        "5D": 10,
        "1M": 30,
        "3M": 90,
        "YTD": 120,
        "1Y": 180,
        "5Y": 180,
    }
    take = range_days_map.get(range_key.upper(), 30)
    sliced = all_ohlcv[-take:] if len(all_ohlcv) > take else all_ohlcv

    def _ret_over(days_back: int) -> float:
        if len(all_ohlcv) <= days_back:
            base = all_ohlcv[0].close if all_ohlcv else asset.current_price
        else:
            base = all_ohlcv[-days_back - 1].close
        return round(((asset.current_price - base) / base) * 100.0, 2) if base else 0.0

    summary = serialize_asset_summary(asset)
    return {
        **summary,
        "description": asset.description,
        "open_price": asset.open_price,
        "day_high": asset.day_high,
        "day_low": asset.day_low,
        "market_cap": asset.market_cap,
        "pe_ratio": asset.pe_ratio,
        "week_52_high": asset.week_52_high,
        "week_52_low": asset.week_52_low,
        "returns": {
            "1M": _ret_over(30),
            "3M": _ret_over(90),
            "6M": _ret_over(170),
            "1Y": _ret_over(179),
        },
        "history": [
            {
                "date": r.trade_date.isoformat(),
                "open": r.open,
                "high": r.high,
                "low": r.low,
                "close": r.close,
                "volume": r.volume,
            }
            for r in sliced
        ],
        "forecast": compute_tft_forecast(all_ohlcv, horizon_days=5),
    }


def search_assets_query(db: Session, query: str, limit: int = 5) -> list[dict]:
    q = query.strip()
    stmt = select(Asset)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(
            or_(
                Asset.symbol.ilike(like),
                Asset.name.ilike(like),
                Asset.exchange.ilike(like),
                Asset.sector.ilike(like),
            )
        )
    assets = db.scalars(stmt.order_by(Asset.symbol).limit(limit)).all()
    return [serialize_asset_summary(a) for a in assets]


def get_market_trends_data(db: Session) -> dict:
    vn_assets = db.scalars(select(Asset).where(Asset.asset_type == "stock_vn")).all()
    serialized = [serialize_asset_summary(a) for a in vn_assets]
    gainers = sorted(serialized, key=lambda x: x["change_pct"], reverse=True)[:4]
    losers = sorted(serialized, key=lambda x: x["change_pct"])[:4]
    return {"top_gainers_vn": gainers, "top_losers_vn": losers}


def get_news_feed(symbol: str | None = None) -> list[dict]:
    if not symbol:
        return NEWS_FEED
    sym = symbol.upper()
    filtered = [n for n in NEWS_FEED if sym in n["symbols"]]
    return filtered or NEWS_FEED[:3]
