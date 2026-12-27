"""Тесты Telegram-бота (офлайн, без сети: send подменяется)."""


def _setup(tmp_path, monkeypatch):
    from freelanceforge import db
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "tg.db")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()


def test_handle_status_and_chat(tmp_path, monkeypatch):
    _setup(tmp_path, monkeypatch)
    from freelanceforge import db, notify, telegram_bot

    sent = []
    monkeypatch.setattr(notify, "send", lambda text, chat_id=None: sent.append((chat_id, text)) or True)

    telegram_bot.handle({"chat": {"id": 123}, "text": "/status"})
    assert sent and "Заказы" in sent[-1][1]

    telegram_bot.handle({"chat": {"id": 123}, "text": "сделай лендинг за 3 дня"})
    assert sent and ("Принял" in sent[-1][1] or "План" in sent[-1][1])

    rows = db.query("SELECT body FROM messages WHERE role = 'user'")
    assert any("лендинг" in r["body"] for r in rows)
    # chat_id запомнен для уведомлений
    assert db.get_setting("telegram_chat_id") == "123"


def test_run_without_token_is_noop(monkeypatch):
    from freelanceforge import telegram_bot
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "telegram_bot_token", "")
    telegram_bot.run()  # не должен зависнуть/упасть
