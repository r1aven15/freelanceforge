"""Тесты моста чата: пользователь ↔ агент через API."""

from fastapi.testclient import TestClient


def test_chat_flow(tmp_path, monkeypatch):
    from freelanceforge import db, api
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "t.db")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()

    with TestClient(api.app) as client:
        # пользователь пишет
        r = client.post("/api/chat", json={"body": "Привет, агент"})
        assert r.status_code == 200
        assert r.json()["bridge"]["mode"] in ("offline", "openhands")

        # агент видит сообщение во входящих
        inbox = client.get("/api/agent/inbox").json()
        assert any(m["body"] == "Привет, агент" and m["role"] == "user" for m in inbox)

        # агент отвечает
        r = client.post("/api/agent/reply", json={"body": "Привет! Слушаю задачу."})
        assert r.status_code == 200

        # в чате есть обе стороны
        msgs = client.get("/api/chat").json()
        roles = {m["role"] for m in msgs}
        assert "user" in roles and "agent" in roles

        # статус моста
        st = client.get("/api/agent/status").json()
        assert "openhands_configured" in st


def test_inbox_peek_does_not_consume(tmp_path, monkeypatch):
    from freelanceforge import db, api
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "t2.db")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()

    with TestClient(api.app) as client:
        client.post("/api/chat", json={"body": "раз"})
        peek = client.get("/api/agent/inbox?peek=true").json()
        again = client.get("/api/agent/inbox").json()
        assert any(m["body"] == "раз" for m in peek)
        assert any(m["body"] == "раз" for m in again)
