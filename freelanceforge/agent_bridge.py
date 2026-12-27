"""Мост к OpenHands agent-server по IP (self-hosted, бесплатно).

Идея: FreelanceForge хранит переписку в таблице `messages`. Любой агент
(локальный OpenHands, этот чат, внешний бот) может:
  * читать новые сообщения пользователя — GET  /api/agent/inbox
  * отвечать в чат               — POST /api/agent/reply

Дополнительно, если задан OPENHANDS_BASE_URL (например http://192.168.1.50:3000),
сообщения пользователя автоматически пересылаются в agent-server, а ответы
подтягиваются обратно. Точные пути agent-server могут отличаться по версии —
их можно переопределить в .env (см. ниже). Любая ошибка сети не ломает чат:
сообщение всё равно сохраняется локально.
"""

from __future__ import annotations

import httpx

from .config import settings
from . import db

CONV_KEY = "openhands_conversation_id"


class AgentBridge:
    @property
    def configured(self) -> bool:
        return bool(settings.openhands_base_url)

    def _headers(self) -> dict:
        h = {"Content-Type": "application/json"}
        if settings.openhands_api_key:
            h["Authorization"] = f"Bearer {settings.openhands_api_key}"
        return h

    def _base(self) -> str:
        return settings.openhands_base_url.rstrip("/")

    def conversation_id(self) -> str | None:
        return db.get_setting(CONV_KEY)

    def dispatch(self, text: str) -> dict:
        """Переслать сообщение пользователя в OpenHands. Возвращает статус."""
        if not self.configured:
            return {"mode": "offline", "ok": False}
        try:
            with httpx.Client(timeout=45, headers=self._headers()) as client:
                conv = self.conversation_id()
                if conv:
                    r = client.post(
                        f"{self._base()}/api/conversations/{conv}/messages",
                        json={"message": text},
                    )
                else:
                    r = client.post(
                        f"{self._base()}/api/conversations",
                        json={"initial_user_msg": text},
                    )
                r.raise_for_status()
                data = r.json() if r.content else {}
                new_id = _extract_id(data)
                if new_id and not conv:
                    db.set_setting(CONV_KEY, str(new_id))
                return {"mode": "openhands", "ok": True, "conversation": new_id}
        except Exception as exc:  # noqa: BLE001
            db.log_event("agent_bridge_error", f"OpenHands: {exc}"[:300])
            return {"mode": "openhands", "ok": False, "error": str(exc)[:200]}

    def poll(self) -> list[str]:
        """Забрать новые ответы агента из agent-server (best-effort)."""
        if not self.configured or not self.conversation_id():
            return []
        conv = self.conversation_id()
        texts: list[str] = []
        for path in (
            f"/api/conversations/{conv}/messages",
            f"/api/conversations/{conv}/events",
        ):
            try:
                with httpx.Client(timeout=20, headers=self._headers()) as client:
                    r = client.get(self._base() + path)
                    r.raise_for_status()
                    texts = _extract_assistant_text(r.json())
                    if texts:
                        break
            except Exception:  # noqa: BLE001
                continue
        return texts


def _extract_id(data: dict) -> str | None:
    if not isinstance(data, dict):
        return None
    for key in ("id", "conversation_id", "conversationId"):
        if data.get(key):
            return str(data[key])
    if isinstance(data.get("conversation"), dict):
        return _extract_id(data["conversation"])
    return None


def _extract_assistant_text(data) -> list[str]:
    """Достаёт тексты роли assistant из разных форматов ответа."""
    out: list[str] = []
    items = data if isinstance(data, list) else data.get("messages") or data.get("events") or []
    if isinstance(items, dict):
        items = [items]
    for it in items:
        if not isinstance(it, dict):
            continue
        role = it.get("role") or it.get("source") or it.get("sender")
        if role not in ("assistant", "agent", "ai"):
            continue
        text = it.get("content") or it.get("message") or it.get("text") or it.get("body")
        if isinstance(text, list):  # OpenAI-style content blocks
            text = " ".join(b.get("text", "") for b in text if isinstance(b, dict))
        if text:
            out.append(str(text).strip())
    return out


bridge = AgentBridge()
