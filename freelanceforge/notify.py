"""Telegram-уведомления (опционально, бесплатно через BotFather).

Если TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID не заданы — все вызовы тихо
игнорируются, приложение работает как обычно.
"""

from __future__ import annotations

import httpx

from .config import settings
from . import db


def configured() -> bool:
    return bool(settings.telegram_bot_token and settings.telegram_chat_id)


def send(text: str) -> bool:
    if not configured():
        return False
    try:
        url = f"https://api.telegram.org/bot{settings.telegram_bot_token}/sendMessage"
        with httpx.Client(timeout=15) as client:
            r = client.post(url, json={
                "chat_id": settings.telegram_chat_id,
                "text": text[:4000],
                "parse_mode": "HTML",
                "disable_web_page_preview": True,
            })
            r.raise_for_status()
        return True
    except Exception as exc:  # noqa: BLE001
        db.log_event("telegram_error", f"{exc}"[:200])
        return False


def notify_new_job(job: dict) -> None:
    send(
        "🆕 <b>Новый заказ</b>\n"
        f"{job.get('title','')}\n"
        f"💰 {job.get('budget') or '—'} · ⭐ {round(job.get('score', 0))}/100\n"
        f"{job.get('url','')}"
    )


def notify_proposal(job: dict, price: str) -> None:
    send(
        "✍ <b>Предложение готово</b>\n"
        f"{job.get('title','')}\n💰 {price}\nОткрой панель, чтобы отправить."
    )
