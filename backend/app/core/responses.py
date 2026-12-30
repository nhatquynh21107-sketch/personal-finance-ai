from __future__ import annotations

from typing import Any


class AppError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.details = details or {}


def ok(data: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    res: dict[str, Any] = {"ok": True, "data": data}
    if meta:
        res["meta"] = meta
    return res


def err_payload(code: str, message: str, details: dict[str, Any] | None = None) -> dict[str, Any]:
    return {"ok": False, "error": {"code": code, "message": message, "details": details or {}}}
