from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "FinAgent AI — Personal Finance & Market Intelligence"
    app_env: str = "development"
    app_secret_key: str = "finagent-dev-secret-change-in-production-64chars-2026"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7
    database_url: str = "sqlite:///./finagent_dev.db"
    allowed_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,"
        "http://localhost:3002,http://127.0.0.1:3002"
    )

    gemini_api_key: str = ""
    gemini_model_primary: str = "gemini-2.5-flash"
    gemini_model_fallbacks: str = "gemini-2.5-flash-lite,gemini-2.0-flash,gemini-flash-latest"

    @property
    def jwt_secret(self) -> str:
        return self.app_secret_key

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def gemini_models(self) -> list[str]:
        fallbacks = [m.strip() for m in self.gemini_model_fallbacks.split(",") if m.strip()]
        return [self.gemini_model_primary] + [m for m in fallbacks if m != self.gemini_model_primary]


@lru_cache
def get_settings() -> Settings:
    return Settings()
