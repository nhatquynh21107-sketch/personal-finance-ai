from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import Asset, User, WatchlistItem
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.auth.router import ensure_default_watchlist
from app.modules.market.service import (
    get_asset_detail_data,
    get_market_trends_data,
    get_news_feed,
    search_assets_query,
    serialize_asset_summary,
)

router = APIRouter(tags=["market"])


class WatchlistAddRequest(BaseModel):
    symbol: str = Field(min_length=1, max_length=32)


class WatchlistStarRequest(BaseModel):
    starred: bool


@router.get("/market/ticker")
def get_ticker(db: Session = Depends(get_db)):
    assets = db.scalars(select(Asset).order_by(Asset.symbol)).all()
    return ok([serialize_asset_summary(a) for a in assets])


@router.get("/market/news")
def get_news(symbol: str | None = Query(default=None)):
    return ok(get_news_feed(symbol))


@router.get("/market/trends")
def get_trends(db: Session = Depends(get_db)):
    return ok(get_market_trends_data(db))


@router.get("/market/search")
def search_market(q: str = Query(default=""), db: Session = Depends(get_db)):
    return ok(search_assets_query(db, q, limit=5))


@router.get("/market/assets/{symbol}")
def get_asset_detail(
    symbol: str,
    range: str = Query(default="1M"),
    db: Session = Depends(get_db),
):
    detail = get_asset_detail_data(db, symbol, range_key=range)
    if not detail:
        raise AppError("ASSET_NOT_FOUND", f"Không tìm thấy mã tài sản '{symbol}'.", status_code=404)
    return ok(detail)


# ---------- WATCHLIST ----------


@router.get("/watchlist")
def list_watchlist(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    wl = ensure_default_watchlist(db, current_user.id)
    db.commit()
    rows = db.scalars(
        select(WatchlistItem)
        .where(WatchlistItem.watchlist_id == wl.id)
        .order_by(desc(WatchlistItem.starred), desc(WatchlistItem.created_at))
    ).all()

    items = []
    for row in rows:
        asset = db.get(Asset, row.symbol)
        if not asset:
            continue
        items.append(
            {
                "id": row.id,
                "starred": row.starred,
                **serialize_asset_summary(asset),
            }
        )
    return ok({"watchlist_id": wl.id, "name": wl.name, "items": items})


@router.post("/watchlist")
def add_to_watchlist(
    payload: WatchlistAddRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sym = payload.symbol.strip().upper()
    asset = db.get(Asset, sym)
    if not asset:
        raise AppError("ASSET_NOT_FOUND", f"Mã '{sym}' chưa được hỗ trợ trong hệ thống.", status_code=404)

    wl = ensure_default_watchlist(db, current_user.id)
    existing = db.scalar(
        select(WatchlistItem).where(WatchlistItem.watchlist_id == wl.id, WatchlistItem.symbol == sym)
    )
    if existing:
        return ok({"id": existing.id, "starred": existing.starred, **serialize_asset_summary(asset)})

    item = WatchlistItem(watchlist_id=wl.id, symbol=sym, starred=False)
    db.add(item)
    db.commit()
    db.refresh(item)
    return ok({"id": item.id, "starred": item.starred, **serialize_asset_summary(asset)})


@router.patch("/watchlist/{item_id}/star")
def toggle_watchlist_star(
    item_id: str,
    payload: WatchlistStarRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    wl = ensure_default_watchlist(db, current_user.id)
    item = db.scalar(
        select(WatchlistItem).where(WatchlistItem.id == item_id, WatchlistItem.watchlist_id == wl.id)
    )
    if not item:
        raise AppError("WATCHLIST_ITEM_NOT_FOUND", "Không tìm thấy mã trong danh sách theo dõi.", status_code=404)
    item.starred = payload.starred
    db.commit()
    return ok({"id": item.id, "symbol": item.symbol, "starred": item.starred})


@router.delete("/watchlist/{item_id}")
def delete_watchlist_item(
    item_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    wl = ensure_default_watchlist(db, current_user.id)
    item = db.scalar(
        select(WatchlistItem).where(WatchlistItem.id == item_id, WatchlistItem.watchlist_id == wl.id)
    )
    if not item:
        raise AppError("WATCHLIST_ITEM_NOT_FOUND", "Không tìm thấy mã trong danh sách theo dõi.", status_code=404)
    db.delete(item)
    db.commit()
    return ok({"deleted_id": item_id})
