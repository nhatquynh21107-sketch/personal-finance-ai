from __future__ import annotations

import datetime as dt
from collections import defaultdict
from datetime import timedelta
from io import BytesIO

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.models import Expense, Income, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user

router = APIRouter(tags=["finance"])


class IncomeCreate(BaseModel):
    icon: str = Field(default="💰", max_length=32)
    source: str = Field(min_length=1, max_length=120)
    amount: float = Field(gt=0)
    date: dt.date
    note: str | None = Field(default=None, max_length=500)


class IncomeUpdate(BaseModel):
    icon: str | None = Field(default=None, max_length=32)
    source: str | None = Field(default=None, min_length=1, max_length=120)
    amount: float | None = Field(default=None, gt=0)
    date: dt.date | None = None
    note: str | None = Field(default=None, max_length=500)


class ExpenseCreate(BaseModel):
    icon: str = Field(default="🛍️", max_length=32)
    category: str = Field(min_length=1, max_length=120)
    amount: float = Field(gt=0)
    date: dt.date
    note: str | None = Field(default=None, max_length=500)


class ExpenseUpdate(BaseModel):
    icon: str | None = Field(default=None, max_length=32)
    category: str | None = Field(default=None, min_length=1, max_length=120)
    amount: float | None = Field(default=None, gt=0)
    date: dt.date | None = None
    note: str | None = Field(default=None, max_length=500)


def _resolve_date_range(start_date: dt.date | None, end_date: dt.date | None) -> tuple[dt.date, dt.date]:
    today = dt.date.today()
    s = start_date or (today - timedelta(days=30))
    e = end_date or today
    if s > e:
        raise AppError(
            "INVALID_DATE_RANGE",
            "Ngày bắt đầu không được lớn hơn ngày kết thúc.",
            status_code=400,
        )
    return s, e


def _serialize_income(item: Income) -> dict:
    return {
        "id": item.id,
        "icon": item.icon,
        "source": item.source,
        "amount": item.amount,
        "date": item.date.isoformat(),
        "note": item.note,
        "created_at": item.created_at.isoformat(),
    }


def _serialize_expense(item: Expense) -> dict:
    return {
        "id": item.id,
        "icon": item.icon,
        "category": item.category,
        "amount": item.amount,
        "date": item.date.isoformat(),
        "note": item.note,
        "created_at": item.created_at.isoformat(),
    }


def _build_excel(title: str, headers: list[str], rows: list[list]) -> BytesIO:
    wb = Workbook()
    ws = wb.active
    ws.title = title

    header_fill = PatternFill(start_color="7C3AED", end_color="7C3AED", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    ws.append(headers)
    for col_idx in range(1, len(headers) + 1):
        cell = ws.cell(row=1, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    for row in rows:
        ws.append(row)

    for col in ws.columns:
        max_len = max(len(str(c.value or "")) for c in col) + 4
        ws.column_dimensions[col[0].column_letter].width = min(max_len, 40)

    buf = BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


# ---------- INCOMES ----------


@router.get("/incomes")
def list_incomes(
    start_date: dt.date | None = Query(default=None),
    end_date: dt.date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s, e = _resolve_date_range(start_date, end_date)
    items = db.scalars(
        select(Income)
        .where(Income.user_id == current_user.id, Income.date >= s, Income.date <= e)
        .order_by(desc(Income.date), desc(Income.created_at))
    ).all()
    total = sum(i.amount for i in items)
    return ok(
        {
            "items": [_serialize_income(i) for i in items],
            "total_amount": total,
            "start_date": s.isoformat(),
            "end_date": e.isoformat(),
        }
    )


@router.post("/incomes")
def create_income(
    payload: IncomeCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = Income(
        user_id=current_user.id,
        icon=payload.icon.strip() or "💰",
        source=payload.source.strip(),
        amount=round(payload.amount, 2),
        date=payload.date,
        note=payload.note.strip() if payload.note else None,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return ok(_serialize_income(item))


@router.put("/incomes/{income_id}")
def update_income(
    income_id: str,
    payload: IncomeUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.scalar(select(Income).where(Income.id == income_id, Income.user_id == current_user.id))
    if not item:
        raise AppError("INCOME_NOT_FOUND", "Không tìm thấy khoản thu nhập này.", status_code=404)

    if payload.icon is not None:
        item.icon = payload.icon.strip() or "💰"
    if payload.source is not None:
        item.source = payload.source.strip()
    if payload.amount is not None:
        item.amount = round(payload.amount, 2)
    if payload.date is not None:
        item.date = payload.date
    if payload.note is not None:
        item.note = payload.note.strip() or None

    db.commit()
    db.refresh(item)
    return ok(_serialize_income(item))


@router.delete("/incomes/{income_id}")
def delete_income(
    income_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.scalar(select(Income).where(Income.id == income_id, Income.user_id == current_user.id))
    if not item:
        raise AppError("INCOME_NOT_FOUND", "Không tìm thấy khoản thu nhập này.", status_code=404)
    db.delete(item)
    db.commit()
    return ok({"deleted_id": income_id})


@router.get("/incomes/export")
def export_incomes(
    start_date: dt.date | None = Query(default=None),
    end_date: dt.date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s, e = _resolve_date_range(start_date, end_date)
    items = db.scalars(
        select(Income)
        .where(Income.user_id == current_user.id, Income.date >= s, Income.date <= e)
        .order_by(desc(Income.date))
    ).all()
    rows = [[i.source, i.amount, i.date.isoformat(), i.note or ""] for i in items]
    buf = _build_excel("Income Details", ["Nguồn thu nhập", "Số tiền (VND)", "Ngày", "Ghi chú"], rows)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Income_details.xlsx"'},
    )


# ---------- EXPENSES ----------


@router.get("/expenses")
def list_expenses(
    start_date: dt.date | None = Query(default=None),
    end_date: dt.date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s, e = _resolve_date_range(start_date, end_date)
    items = db.scalars(
        select(Expense)
        .where(Expense.user_id == current_user.id, Expense.date >= s, Expense.date <= e)
        .order_by(desc(Expense.date), desc(Expense.created_at))
    ).all()
    total = sum(i.amount for i in items)
    return ok(
        {
            "items": [_serialize_expense(i) for i in items],
            "total_amount": total,
            "start_date": s.isoformat(),
            "end_date": e.isoformat(),
        }
    )


@router.post("/expenses")
def create_expense(
    payload: ExpenseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = Expense(
        user_id=current_user.id,
        icon=payload.icon.strip() or "🛍️",
        category=payload.category.strip(),
        amount=round(payload.amount, 2),
        date=payload.date,
        note=payload.note.strip() if payload.note else None,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return ok(_serialize_expense(item))


@router.put("/expenses/{expense_id}")
def update_expense(
    expense_id: str,
    payload: ExpenseUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.scalar(select(Expense).where(Expense.id == expense_id, Expense.user_id == current_user.id))
    if not item:
        raise AppError("EXPENSE_NOT_FOUND", "Không tìm thấy khoản chi tiêu này.", status_code=404)

    if payload.icon is not None:
        item.icon = payload.icon.strip() or "🛍️"
    if payload.category is not None:
        item.category = payload.category.strip()
    if payload.amount is not None:
        item.amount = round(payload.amount, 2)
    if payload.date is not None:
        item.date = payload.date
    if payload.note is not None:
        item.note = payload.note.strip() or None

    db.commit()
    db.refresh(item)
    return ok(_serialize_expense(item))


@router.delete("/expenses/{expense_id}")
def delete_expense(
    expense_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.scalar(select(Expense).where(Expense.id == expense_id, Expense.user_id == current_user.id))
    if not item:
        raise AppError("EXPENSE_NOT_FOUND", "Không tìm thấy khoản chi tiêu này.", status_code=404)
    db.delete(item)
    db.commit()
    return ok({"deleted_id": expense_id})


@router.get("/expenses/export")
def export_expenses(
    start_date: dt.date | None = Query(default=None),
    end_date: dt.date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s, e = _resolve_date_range(start_date, end_date)
    items = db.scalars(
        select(Expense)
        .where(Expense.user_id == current_user.id, Expense.date >= s, Expense.date <= e)
        .order_by(desc(Expense.date))
    ).all()
    rows = [[i.category, i.amount, i.date.isoformat(), i.note or ""] for i in items]
    buf = _build_excel("Expense Details", ["Danh mục chi tiêu", "Số tiền (VND)", "Ngày", "Ghi chú"], rows)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="Expense_details.xlsx"'},
    )


# ---------- DASHBOARD SUMMARY ----------


@router.get("/dashboard/summary")
def dashboard_summary(
    start_date: dt.date | None = Query(default=None),
    end_date: dt.date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s, e = _resolve_date_range(start_date, end_date)

    incomes = db.scalars(
        select(Income)
        .where(Income.user_id == current_user.id, Income.date >= s, Income.date <= e)
        .order_by(desc(Income.date), desc(Income.created_at))
    ).all()
    expenses = db.scalars(
        select(Expense)
        .where(Expense.user_id == current_user.id, Expense.date >= s, Expense.date <= e)
        .order_by(desc(Expense.date), desc(Expense.created_at))
    ).all()

    total_income = sum(i.amount for i in incomes)
    total_expense = sum(x.amount for x in expenses)
    total_balance = total_income - total_expense

    # Dual time-series by date
    daily_income: dict[str, float] = defaultdict(float)
    daily_expense: dict[str, float] = defaultdict(float)
    for i in incomes:
        daily_income[i.date.isoformat()] += i.amount
    for x in expenses:
        daily_expense[x.date.isoformat()] += x.amount

    all_dates = sorted(set(daily_income.keys()) | set(daily_expense.keys()))
    cashflow_series = [
        {
            "date": d,
            "income": round(daily_income[d], 2),
            "expense": round(daily_expense[d], 2),
        }
        for d in all_dates
    ]

    # Recent transactions merged
    recent_transactions = sorted(
        [
            {
                "id": i.id,
                "type": "income",
                "icon": i.icon,
                "title": i.source,
                "amount": i.amount,
                "date": i.date.isoformat(),
                "note": i.note,
            }
            for i in incomes
        ]
        + [
            {
                "id": x.id,
                "type": "expense",
                "icon": x.icon,
                "title": x.category,
                "amount": x.amount,
                "date": x.date.isoformat(),
                "note": x.note,
            }
            for x in expenses
        ],
        key=lambda r: r["date"],
        reverse=True,
    )[:8]

    # Breakdown by category / source
    expense_by_cat: dict[str, float] = defaultdict(float)
    for x in expenses:
        expense_by_cat[x.category] += x.amount
    expense_breakdown = [
        {"name": k, "amount": round(v, 2)}
        for k, v in sorted(expense_by_cat.items(), key=lambda kv: kv[1], reverse=True)
    ]

    income_by_source: dict[str, float] = defaultdict(float)
    for i in incomes:
        income_by_source[i.source] += i.amount
    income_breakdown = [
        {"name": k, "amount": round(v, 2)}
        for k, v in sorted(income_by_source.items(), key=lambda kv: kv[1], reverse=True)
    ]

    return ok(
        {
            "start_date": s.isoformat(),
            "end_date": e.isoformat(),
            "total_balance": round(total_balance, 2),
            "total_income": round(total_income, 2),
            "total_expense": round(total_expense, 2),
            "cashflow_series": cashflow_series,
            "recent_transactions": recent_transactions,
            "expense_breakdown": expense_breakdown,
            "income_breakdown": income_breakdown,
            "recent_expenses": [_serialize_expense(x) for x in expenses[:5]],
            "recent_incomes": [_serialize_income(i) for i in incomes[:5]],
        }
    )
