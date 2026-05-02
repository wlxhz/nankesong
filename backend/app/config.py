from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_BACKEND = Path(__file__).resolve().parents[1]
_DEFAULT_SQLITE = "sqlite:///" + str((_BACKEND / "nks.db").resolve()).replace("\\", "/")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = _DEFAULT_SQLITE
    jwt_secret: str = "change-me-in-production"
    jwt_expire_hours: int = 720
    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai-next.com/v1"
    openai_model: str = "gpt-5"


ROOT = Path(__file__).resolve().parents[2]

settings = Settings()
