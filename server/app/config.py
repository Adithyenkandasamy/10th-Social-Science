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

    content_dir: str = str((SERVER_DIR.parent / "public" / "content").resolve())
    books_dir: str = str((SERVER_DIR.parent / "Books").resolve())
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    database_url: str = ""
    jwt_secret: str = "dev-secret-change-in-server-env"
    jwt_expire_hours: int = 168
    admin_username: str = "admin"
    admin_password: str = "admin123"
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://127.0.0.1:8001/auth/google/callback"
    firebase_project_id: str = ""
    frontend_url: str = "http://localhost:3000"

    @property
    def google_oauth_configured(self) -> bool:
        return bool(
            self.google_client_id.strip()
            and self.google_client_secret.strip()
            and self.google_redirect_uri.strip()
        )

    @property
    def resolved_content_dir(self) -> Path:
        path = Path(self.content_dir)
        if not path.is_absolute():
            return (SERVER_DIR / path).resolve()
        return path

    @property
    def resolved_books_dir(self) -> Path:
        path = Path(self.books_dir)
        if not path.is_absolute():
            return (SERVER_DIR / path).resolve()
        return path

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
