"""Telegram-уведомления и бот-интерфейс (бесплатно через BotFather).

chat_id берётся из .env (TELEGRAM_CHAT_ID) или запоминается автоматически,
когда вы напишете боту /start. Без токена все вызовы тихо игнорируются.
"""

from __future__ import annotations

from html import escape

import httpx

from .config import settings
from . import db


def _chat_id() -> str:
    return settings.telegram_chat_id or (db.get_setting("telegram_chat_id") or "")


def configured() -> bool:
    return bool(settings.telegram_bot_token and _chat_id())


def remember_chat(chat_id) -> None:
    db.set_setting("telegram_chat_id", str(chat_id))


def api(method: str) -> str:
    return f"https://api.telegram.org/bot{settings.telegram_bot_token}/{method}"


def send(text: str, chat_id=None) -> bool:
    if not settings.telegram_bot_token:
        return False
    target = chat_id or _chat_id()
    if not target:
        return False
    try:
        with httpx.Client(timeout=15) as client:
            r = client.post(api("sendMessage"), json={
                "chat_id": target,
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
        f"{escape(str(job.get('title','')))}\n"
        f"💰 {escape(str(job.get('budget') or '—'))} · ⭐ {round(job.get('score', 0))}/100\n"
        f"{escape(str(job.get('url','')))}"
    )


def notify_proposal(job: dict, price: str) -> None:
    send(
        "✍ <b>Предложение готово</b>\n"
        f"{escape(str(job.get('title','')))}\n💰 {escape(str(price))}\nОткрой панель, чтобы отправить."
    )
