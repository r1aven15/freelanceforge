"""Тесты чата и служебного API (без сети)."""

from fastapi.testclient import TestClient


def test_chat_flow(tmp_path, monkeypatch):
    from freelanceforge import api, db
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "t.db")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()

    with TestClient(api.app) as client:
        # пользователь пишет; без LLM ответ системы — подсказка про Freebuff
        r = client.post("/api/chat", json={"body": "Привет, агент"})
        assert r.status_code == 200
        assert r.json()["mode"] == "offline"

        # внешний агент видит сообщение во входящих
        inbox = client.get("/api/agent/inbox").json()
        assert any(m["body"] == "Привет, агент" and m["role"] == "user" for m in inbox)

        # агент отвечает
        r = client.post("/api/agent/reply", json={"body": "Привет! Слушаю задачу."})
        assert r.status_code == 200

        # в чате есть обе стороны
        msgs = client.get("/api/chat").json()
        roles = {m["role"] for m in msgs}
        assert "user" in roles and "agent" in roles

        st = client.get("/api/agent/status").json()
        assert "llm_online" in st and "auth_enabled" in st


def test_inbox_peek_does_not_consume(tmp_path, monkeypatch):
    from freelanceforge import api, db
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


def test_api_token_protects_api(tmp_path, monkeypatch):
    from freelanceforge import api, db
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "t3.db")
    monkeypatch.setattr(settings, "api_token", "secret123")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()

    with TestClient(api.app) as client:
        assert client.get("/api/jobs").status_code == 401
        assert client.get("/api/jobs", headers={"X-API-Token": "secret123"}).status_code == 200
        assert client.get("/api/jobs?token=secret123").status_code == 200
        assert client.get("/api/health").status_code == 200


def test_site_index_served(tmp_path, monkeypatch):
    from freelanceforge import api, db
    from freelanceforge.config import settings

    monkeypatch.setattr(settings, "db_path", tmp_path / "t4.db")
    monkeypatch.setattr(db, "_conn", None)
    db.init_db()

    with TestClient(api.app) as client:
        r = client.get("/")
        assert r.status_code == 200
        assert "FreelanceForge" in r.text
        assert client.get("/sw.js").status_code == 200
        assert client.get("/static/jobs.json").status_code == 200
