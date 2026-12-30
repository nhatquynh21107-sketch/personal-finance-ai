from __future__ import annotations

import secrets
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import Expense, Income, User, Watchlist, WatchlistItem
from app.core.responses import AppError, ok
from app.core.security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])


class RegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=6, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=1, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class ResetPasswordRequest(BaseModel):
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    reset_token: str = Field(min_length=6, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


def _serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "email": user.email,
        "profile_image_url": user.profile_image_url,
        "created_at": user.created_at.isoformat(),
    }


def ensure_default_watchlist(db: Session, user_id: str) -> Watchlist:
    wl = db.scalar(select(Watchlist).where(Watchlist.user_id == user_id))
    if not wl:
        wl = Watchlist(user_id=user_id, name="My Watchlist")
        db.add(wl)
        db.flush()
    return wl


def seed_user_demo_data(db: Session, user: User) -> dict:
    """Seed realistic Vietnamese 30-day income, expense, and watchlist data for instant demo."""
    today = date.today()
    existing_incomes = db.scalar(select(Income.id).where(Income.user_id == user.id).limit(1))
    existing_expenses = db.scalar(select(Expense.id).where(Expense.user_id == user.id).limit(1))

    created_incomes = 0
    created_expenses = 0

    if not existing_incomes:
        sample_incomes = [
            ("💼", "Lương tháng", 18500000, today - timedelta(days=25), "Lương chính thức"),
            ("💻", "Dự án Freelance", 4200000, today - timedelta(days=18), "Thiết kế web"),
            ("📈", "Cổ tức FPT", 1800000, today - timedelta(days=11), "Cổ tức tiền mặt"),
            ("🎁", "Thưởng dự án", 3500000, today - timedelta(days=4), "Hoàn thành sprint"),
            ("🏦", "Lãi tiết kiệm", 650000, today - timedelta(days=1), "Tiết kiệm kỳ hạn"),
        ]
        for icon, source, amount, dt, note in sample_incomes:
            db.add(Income(user_id=user.id, icon=icon, source=source, amount=amount, date=dt, note=note))
            created_incomes += 1

    if not existing_expenses:
        sample_expenses = [
            ("🏠", "Thuê nhà", 4500000, today - timedelta(days=24), "Tiền phòng + dịch vụ"),
            ("🍜", "Ăn uống", 850000, today - timedelta(days=21), "Đi siêu thị & ăn ngoài"),
            ("⚡", "Điện nước & Internet", 680000, today - timedelta(days=17), "Hóa đơn tháng"),
            ("🛵", "Di chuyển", 450000, today - timedelta(days=14), "Xăng xe & Grab"),
            ("🍜", "Ăn uống", 620000, today - timedelta(days=10), "Cơm trưa văn phòng"),
            ("🛍️", "Mua sắm", 1350000, today - timedelta(days=8), "Đồ dùng cá nhân"),
            ("📚", "Học tập", 790000, today - timedelta(days=5), "Khóa học AI & sách"),
            ("☕", "Giải trí & Cà phê", 320000, today - timedelta(days=2), "Gặp gỡ bạn bè"),
            ("🍜", "Ăn uống", 180000, today, "Bữa trưa & tối"),
        ]
        for icon, category, amount, dt, note in sample_expenses:
            db.add(Expense(user_id=user.id, icon=icon, category=category, amount=amount, date=dt, note=note))
            created_expenses += 1

    wl = ensure_default_watchlist(db, user.id)
    existing_items = db.scalars(select(WatchlistItem.symbol).where(WatchlistItem.watchlist_id == wl.id)).all()
    if not existing_items:
        for sym, starred in [("AAPL", True), ("FPT.VN", True), ("BTCUSDT", False), ("VNM.VN", False)]:
            db.add(WatchlistItem(watchlist_id=wl.id, symbol=sym, starred=starred))

    db.commit()
    return {"created_incomes": created_incomes, "created_expenses": created_expenses}


@router.post("/register")
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise AppError("EMAIL_EXISTS", "Email này đã được đăng ký.", status_code=409)

    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    ensure_default_watchlist(db, user.id)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email)
    return ok({"access_token": token, "token_type": "bearer", "user": _serialize_user(user)})


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError("INVALID_CREDENTIALS", "Email hoặc mật khẩu không chính xác.", status_code=401)

    token = create_access_token(user.id, user.email)
    return ok({"access_token": token, "token_type": "bearer", "user": _serialize_user(user)})


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user:
        raise AppError("EMAIL_NOT_FOUND", "Không tìm thấy tài khoản với email này.", status_code=404)

    token = secrets.token_urlsafe(12)
    user.reset_token = token
    user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    db.commit()
    return ok(
        {
            "message": "Mã đặt lại mật khẩu đã được tạo (hiệu lực 30 phút).",
            "demo_reset_token": token,
        }
    )


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not user.reset_token or user.reset_token != payload.reset_token.strip():
        raise AppError("INVALID_RESET_TOKEN", "Mã đặt lại mật khẩu không hợp lệ.", status_code=400)

    if user.reset_token_expires_at:
        exp = user.reset_token_expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < datetime.now(timezone.utc):
            raise AppError("EXPIRED_RESET_TOKEN", "Mã đặt lại mật khẩu đã hết hạn.", status_code=400)

    user.password_hash = hash_password(payload.new_password)
    user.reset_token = None
    user.reset_token_expires_at = None
    db.commit()
    return ok({"message": "Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới."})


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return ok(_serialize_user(current_user))


@router.post("/demo-seed")
def demo_seed(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    result = seed_user_demo_data(db, current_user)
    return ok({"message": "Đã khởi tạo dữ liệu mẫu thành công.", **result})
