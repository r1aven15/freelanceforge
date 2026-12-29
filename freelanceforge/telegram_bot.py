"""Telegram-бот FreelanceForge — управление студией с телефона (Android/Termux).

Long-polling, без вебхуков и белого IP. Запуск:
    python run.py telegram
или
    python -m freelanceforge.telegram_bot

Команды: /start /help /status /jobs /ingest /autopilot /proposals /id
Любой другой текст уходит агенту в чат и сохраняется в общей истории.
"""

from __future__ import annotations

import time

import httpx

from . import autopilot, db, ingestion, notify
from .config import settings
from .llm import llm

HELP = (
    "🤖 <b>FreelanceForge</b> — твоя AI-студия.\n\n"
    "/status — сводка\n"
    "/jobs — топ заказов\n"
    "/ingest — собрать свежие заказы (RSS)\n"
    "/autopilot — полный цикл: собрать → оценить → предложения\n"
    "/proposals — последние предложения\n"
    "/id — твой chat_id (для уведомлений)\n\n"
    "Или просто напиши задачу — агент ответит и сохранит в чат."
)


def _get_updates(offset: int) -> list[dict]:
    with httpx.Client(timeout=40) as c:
        r = c.get(notify.api("getUpdates"), params={"timeout": 25, "offset": offset})
        r.raise_for_status()
        return r.json().get("result", [])


def _reply(chat_id, text: str) -> None:
    notify.send(text, chat_id)


def _stats_text() -> str:
    def n(sql: str) -> int:
        row = db.query_one(sql)
        return int(row[0]) if row else 0

    jobs = n("SELECT COUNT(*) FROM jobs")
    props = n("SELECT COUNT(*) FROM proposals")
    proj = n("SELECT COUNT(*) FROM projects")
    done = n("SELECT COUNT(*) FROM projects WHERE status IN ('done','paid','delivered')")
    llm_state = "онлайн" if llm.online else "эвристики"
    return (
        f"📊 Заказы: {jobs}\n"
        f"✍ Предложения: {props}\n"
        f"📁 Проекты: {proj}\n"
        f"✅ Завершено: {done}\n"
        f"🧠 LLM: {llm_state}\n"
        "🤖 Исполнитель: чат Freebuff (кнопка «Задание»)"
    )


def _top_jobs_text(limit: int = 5) -> str:
    rows = db.query("SELECT * FROM jobs ORDER BY score DESC LIMIT ?", (limit,))
    if not rows:
        return "Заказов нет. Нажми /ingest."
    return "\n".join(
        f"• {r['title'][:60]} — ⭐{round(r['score'] or 0)}/100, {r['budget'] or '—'}"
        for r in rows
    )


def _chat_reply(text: str) -> str:
    if llm.online:
        rows = db.query(
            "SELECT role, body FROM (SELECT * FROM messages ORDER BY id DESC LIMIT 12) "
            "ORDER BY id ASC")
        msgs = [{"role": "system", "content": (
            "Ты исполнитель AI-фриланс-студии. Помни контекст диалога, отвечай кратко и "
            "по делу, на языке пользователя. Предложи план из 3 шагов и один уточняющий "
            "вопрос.")}]
        for r in rows:
            if r["role"] == "user":
                msgs.append({"role": "user", "content": r["body"]})
            elif r["role"] == "agent":
                msgs.append({"role": "assistant", "content": r["body"]})
        if not any(m["role"] == "user" for m in msgs[1:]):
            msgs.append({"role": "user", "content": text})
        ans = llm.chat(msgs, max_tokens=500)
        if ans:
            return ans
    return (
        f"Принял: «{text[:150]}».\n\n"
        "План:\n1) Уточню детали\n2) Соберу результат\n3) Сдам с инструкцией\n\n"
        "Что важнее сделать первым?"
    )


def handle(message: dict) -> None:
    chat_id = (message.get("chat") or {}).get("id")
    text = (message.get("text") or "").strip()
    if not chat_id:
        return
    notify.remember_chat(chat_id)  # уведомления пойдут в этот чат
    if not text:
        _reply(chat_id, "Пока понимаю только текст 🙂")
        return

    cmd = text.split()[0].lower().split("@")[0]
    if cmd in ("/start", "/help"):
        _reply(chat_id, HELP)
    elif cmd == "/id":
        _reply(chat_id, f"Ваш chat_id: <code>{chat_id}</code>")
    elif cmd == "/status":
        _reply(chat_id, _stats_text())
    elif cmd == "/jobs":
        _reply(chat_id, "🔥 <b>Топ заказов</b>\n" + _top_jobs_text())
    elif cmd == "/ingest":
        _reply(chat_id, "Собираю RSS…")
        try:
            st = ingestion.ingest()
            _reply(chat_id, f"Готово. Новых заказов: {st.get('new_jobs', 0)}.")
        except Exception as exc:  # noqa: BLE001
            _reply(chat_id, f"Ошибка сбора: {exc}")
    elif cmd == "/autopilot":
        _reply(chat_id, "⚡ Запускаю автопилот…")
        try:
            res = autopilot.run(top_n=5)
            _reply(chat_id, (
                f"Автопилот готов:\nсобрано {res['new_jobs']}, "
                f"оценено {res['scored']}, предложений {res['proposals']}."))
        except Exception as exc:  # noqa: BLE001
            _reply(chat_id, f"Ошибка: {exc}")
    elif cmd == "/proposals":
        rows = db.query(
            "SELECT p.*, j.title FROM proposals p JOIN jobs j ON j.id = p.job_id "
            "ORDER BY p.id DESC LIMIT 5")
        if not rows:
            _reply(chat_id, "Предложений нет. Запусти /autopilot.")
        else:
            _reply(chat_id, "\n\n".join(
                f"✍ <b>{r['title'][:50]}</b>\n{r['body'][:280]}…" for r in rows))
    else:
        db.execute(
            "INSERT INTO messages (role, body, created_at, read) VALUES ('user', ?, ?, 0)",
            (text, db.now()))
        ans = _chat_reply(text)
        db.execute(
            "INSERT INTO messages (role, body, created_at, read) VALUES ('agent', ?, ?, 1)",
            (ans, db.now()))
        _reply(chat_id, ans)


def run(poll_interval: float = 1.0) -> None:
    db.init_db()
    if not settings.telegram_bot_token:
        print("TELEGRAM_BOT_TOKEN не задан — бот выключен.")
        return
    print("Telegram-бот запущен. Напишите /start своему боту.")
    offset = 0
    while True:
        try:
            for upd in _get_updates(offset):
                offset = max(offset, int(upd["update_id"]) + 1)
                msg = upd.get("message") or upd.get("edited_message")
                if msg:
                    chat_id = (msg.get("chat") or {}).get("id")
                    print("incoming:", chat_id, (msg.get("text") or "")[:40], flush=True)
                    handle(msg)
        except Exception as exc:  # noqa: BLE001
            print("poll error:", exc)
            time.sleep(3)
        time.sleep(poll_interval)


if __name__ == "__main__":
    run()
