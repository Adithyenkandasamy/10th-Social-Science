from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVER_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Application settings loaded from environment variables or server/.env."""

    model_config = SettingsConfigDict(
        env_file=str(SERVER_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    ai_provider: str = "gemini"
    llm_model: str = "gemini-2.5-flash"
    llm_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    content_dir: str = str((SERVER_DIR.parent / "public" / "content").resolve())
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    rate_limit_requests: int = 20
    rate_limit_window_seconds: int = 60

    @property
    def resolved_content_dir(self) -> Path:
        path = Path(self.content_dir)
        if not path.is_absolute():
            return (SERVER_DIR / path).resolve()
        return path

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
