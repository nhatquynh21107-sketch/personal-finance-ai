from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.database import SessionLocal, engine
from app.core.models import Base
from app.core.responses import AppError, err_payload, ok
from app.modules.agent.router import router as agent_router
from app.modules.auth.router import router as auth_router
from app.modules.finance.router import router as finance_router
from app.modules.market.router import router as market_router
from app.modules.market.service import seed_market_data


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_market_data(db)
    yield


settings = get_settings()
app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _cors_headers(request: Request) -> dict[str, str]:
    origin = request.headers.get("origin")
    if origin and (
        origin.rstrip("/") in settings.cors_origins
        or "*" in settings.cors_origins
        or origin.endswith(".vercel.app")
    ):
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
        }
    return {}


@app.middleware("http")
async def attach_request_id(request: Request, call_next):
    req_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    response = await call_next(request)
    response.headers["x-request-id"] = req_id
    return response


@app.exception_handler(AppError)
async def app_error_handler(request: Request, exc: AppError):
    return JSONResponse(
        status_code=exc.status_code,
        content=err_payload(exc.code, exc.message, exc.details),
        headers=_cors_headers(request),
    )


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content=err_payload("INTERNAL_ERROR", "Đã xảy ra lỗi hệ thống. Vui lòng thử lại.", {"detail": str(exc)}),
        headers=_cors_headers(request),
    )


@app.get("/api/v1/health")
def health():
    return ok(
        {
            "status": "healthy",
            "service": settings.app_name,
            "env": settings.app_env,
            "gemini_configured": bool(settings.gemini_api_key.strip()),
            "gemini_model": settings.gemini_model_primary,
        }
    )


app.include_router(auth_router, prefix="/api/v1")
app.include_router(finance_router, prefix="/api/v1")
app.include_router(market_router, prefix="/api/v1")
app.include_router(agent_router, prefix="/api/v1")
