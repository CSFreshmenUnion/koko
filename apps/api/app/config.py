import os
from dataclasses import dataclass, field


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default)


@dataclass(frozen=True)
class Settings:
    database_url: str = field(default_factory=lambda: _env("DATABASE_URL", "postgresql+psycopg://karno:karno@localhost:47314/karno"))
    app_origin: str = field(default_factory=lambda: _env("APP_ORIGIN", "http://localhost:47310"))
    app_env: str = field(default_factory=lambda: _env("APP_ENV", "development"))
    session_days: int = 7

    @property
    def is_dev(self) -> bool:
        return self.app_env == "development"


settings = Settings()
