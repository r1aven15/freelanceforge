"""Конфигурация FreelanceForge.

Всё работает бесплатно «из коробки»: без ключей и без интернета включается
офлайн-режим с эвристиками. Как только вы зададите LLM_BASE_URL (локальный
Ollama, LM Studio, любой OpenAI-совместимый шлюз) — качество текстов растёт,
а логика остаётся той же.
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def _load_dotenv(path: Path) -> None:
    """Минимальный парсер .env, чтобы не тянуть зависимость."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        os.environ.setdefault(key, val)


_load_dotenv(ROOT / ".env")


@dataclass
class Profile:
    """Профиль фрилансера — то, чем система торгует на площадках."""

    name: str = _env("FFORGE_NAME", "AI Freelance Studio")
    tagline: str = _env(
        "FFORGE_TAGLINE",
        "Полный цикл: исследование, дизайн, код, тесты, документация — силами ИИ-агентов.",
    )
    skills: list[str] = field(
        default_factory=lambda: [
            s.strip()
            for s in _env(
                "FFORGE_SKILLS",
                "python,fastapi,web,landing page,automation,scraping,telegram bot,"
                "data analysis,excel,chatgpt,ai integration,api,html,css,javascript,"
                "copywriting,seo,documents,presentation,design",
            ).split(",")
            if s.strip()
        ]
    )
    min_budget: float = float(_env("FFORGE_MIN_BUDGET", "80") or 80)
    hourly_rate: float = float(_env("FFORGE_HOURLY_RATE", "35") or 35)
    currency: str = _env("FFORGE_CURRENCY", "USD")
    languages: list[str] = field(
        default_factory=lambda: [
            s.strip() for s in _env("FFORGE_LANGUAGES", "ru,en").split(",") if s.strip()
        ]
    )


@dataclass
class Settings:
    db_path: Path = Path(_env("FFORGE_DB", str(ROOT / "data" / "forge.db")))
    host: str = _env("FFORGE_HOST", "0.0.0.0")
    # PORT читается хостингами (Render/Fly); FFORGE_PORT — для локального запуска.
    port: int = int(_env("FFORGE_PORT", _env("PORT", "12000")) or 12000)

    # LLM (OpenAI-совместимый). Пусто => офлайн-эвристики.
    llm_base_url: str = _env("LLM_BASE_URL", "")
    llm_api_key: str = _env("LLM_API_KEY", "ollama")
    llm_model: str = _env("LLM_MODEL", "llama3.1")

    # OpenHands agent-server для автоматического выполнения задач.
    # Указывайте IP:порт локального сервера, напр. http://192.168.1.50:3000
    openhands_base_url: str = _env("OPENHANDS_BASE_URL", "")
    openhands_api_key: str = _env("OPENHANDS_API_KEY", "")

    # Telegram-уведомления (опционально, бесплатно через BotFather).
    telegram_bot_token: str = _env("TELEGRAM_BOT_TOKEN", "")
    telegram_chat_id: str = _env("TELEGRAM_CHAT_ID", "")

    profile: Profile = field(default_factory=Profile)

    @property
    def llm_online(self) -> bool:
        return bool(self.llm_base_url)


settings = Settings()
settings.db_path.parent.mkdir(parents=True, exist_ok=True)
