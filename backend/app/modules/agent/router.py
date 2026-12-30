from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.models import Conversation, Message, User
from app.core.responses import AppError, ok
from app.core.security import get_current_user
from app.modules.agent.service import registry, run_plan_and_solve_stream

router = APIRouter(prefix="/agent", tags=["agent"])


class ConversationCreate(BaseModel):
    title: str = Field(default="Cuộc trò chuyện mới", max_length=200)
    model_name: str | None = Field(default=None, max_length=80)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    model_name: str | None = Field(default=None, max_length=80)


@router.get("/tools")
def list_registered_tools():
    return ok(
        [
            {"name": t.name, "description": t.description, "mutates": t.mutates}
            for t in registry.list_tools()
        ]
    )


@router.get("/gemini-test")
def test_gemini_connection():
    settings = get_settings()
    key = settings.gemini_api_key.strip()
    if not key:
        return ok({"gemini_configured": False, "error": "GEMINI_API_KEY chưa được cấu hình trong Environment Variables."})
    masked = f"{key[:6]}...{key[-4:]}" if len(key) > 10 else "***"
    errors: list[dict[str, str]] = []
    try:
        from google import genai  # type: ignore

        client = genai.Client(api_key=key)
        candidates: list[str] = []
        for m in [*settings.gemini_models, "gemini-3.5-flash-lite", "gemini-3.8-flash"]:
            if m and m not in candidates:
                candidates.append(m)
        for m in candidates:
            try:
                resp = client.models.generate_content(model=m, contents="Trả lời đúng 1 từ: OK")
                text = getattr(resp, "text", None)
                if text:
                    return ok(
                        {
                            "gemini_configured": True,
                            "key_preview": masked,
                            "working_model": m,
                            "sample_reply": text.strip()[:60],
                        }
                    )
            except Exception as exc:
                errors.append({"model": m, "error": str(exc)[:300]})
    except Exception as exc:
        errors.append({"model": "init", "error": str(exc)[:300]})
    return ok({"gemini_configured": True, "key_preview": masked, "working_model": None, "errors": errors})


@router.get("/conversations")
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    items = db.scalars(
        select(Conversation)
        .where(Conversation.user_id == current_user.id)
        .order_by(desc(Conversation.updated_at))
    ).all()
    return ok(
        [
            {
                "id": c.id,
                "title": c.title,
                "model_name": c.model_name,
                "created_at": c.created_at.isoformat(),
                "updated_at": c.updated_at.isoformat(),
            }
            for c in items
        ]
    )


@router.post("/conversations")
def create_conversation(
    payload: ConversationCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    conv = Conversation(
        user_id=current_user.id,
        title=payload.title.strip() or "Cuộc trò chuyện mới",
        model_name=payload.model_name or settings.gemini_model_primary,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return ok(
        {
            "id": conv.id,
            "title": conv.title,
            "model_name": conv.model_name,
            "created_at": conv.created_at.isoformat(),
        }
    )


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.scalar(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    if not conv:
        raise AppError("CONVERSATION_NOT_FOUND", "Không tìm thấy cuộc trò chuyện.", status_code=404)
    db.delete(conv)
    db.commit()
    return ok({"deleted_id": conversation_id})


@router.get("/conversations/{conversation_id}/messages")
def get_conversation_messages(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.scalar(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    if not conv:
        raise AppError("CONVERSATION_NOT_FOUND", "Không tìm thấy cuộc trò chuyện.", status_code=404)

    msgs = db.scalars(
        select(Message).where(Message.conversation_id == conv.id).order_by(Message.created_at)
    ).all()
    return ok(
        [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "created_at": m.created_at.isoformat(),
                "metadata": (
                    {
                        "model": m.meta.model,
                        "tokens": m.meta.tokens,
                        "response_time_ms": m.meta.response_time_ms,
                        "tools_used": m.meta.tools_used,
                        "plan_steps": m.meta.plan_steps,
                        "mutated_entities": m.meta.mutated_entities,
                    }
                    if m.meta
                    else None
                ),
            }
            for m in msgs
        ]
    )


@router.post("/conversations/{conversation_id}/chat")
def chat_sse(
    conversation_id: str,
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = db.scalar(
        select(Conversation).where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    if not conv:
        raise AppError("CONVERSATION_NOT_FOUND", "Không tìm thấy cuộc trò chuyện.", status_code=404)

    settings = get_settings()
    model_name = payload.model_name or conv.model_name or settings.gemini_model_primary

    return StreamingResponse(
        run_plan_and_solve_stream(
            db=db,
            user=current_user,
            conversation=conv,
            user_query=payload.message.strip(),
            model_name=model_name,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
