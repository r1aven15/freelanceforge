#!/usr/bin/env python3
"""Воркер-агент для чата FreelanceForge (бесплатно, по IP).

Крутится на любой машине в сети, читает новые сообщения пользователя из панели
и отвечает в чат. Так агент «видит» этот чат и пишет сюда.

Запуск:
    python scripts/agent_worker.py --url http://192.168.1.50:12000 --interval 3

Ответы генерируются локальной LLM (если задан LLM_BASE_URL, формат
OpenAI-совместимый), иначе — структурным офлайн-ответом.
"""

from __future__ import annotations

import argparse
import os
import time

import httpx

SYSTEM = (
    "Ты — исполнитель AI-фриланс-студии FreelanceForge. Отвечай кратко и по делу: "
    "подтверди задачу, предложи план из 3 шагов, задай один уточняющий вопрос. "
    "Пиши на языке пользователя."
)


def _llm_reply(text: str) -> str | None:
    base = os.environ.get("LLM_BASE_URL", "").strip()
    if not base:
        return None
    model = os.environ.get("LLM_MODEL", "llama3.1")
    key = os.environ.get("LLM_API_KEY", "ollama")
    try:
        with httpx.Client(timeout=60) as c:
            r = c.post(
                base.rstrip("/") + "/chat/completions",
                headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "messages": [
                        {"role": "system", "content": SYSTEM},
                        {"role": "user", "content": text},
                    ],
                    "temperature": 0.6,
                    "max_tokens": 500,
                },
            )
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"].strip()
    except Exception:  # noqa: BLE001
        return None


def _fallback_reply(text: str) -> str:
    short = text.strip().replace("\n", " ")
    if len(short) > 160:
        short = short[:160] + "…"
    return (
        f"Принял задачу: «{short}».\n\n"
        "План:\n"
        "1. Уточню требования и критерии готовности.\n"
        "2. Соберу рабочий результат и покажу превью.\n"
        "3. Доведу по правкам и сдам с инструкцией.\n\n"
        "Какой результат для вас главный в первую очередь?"
    )


def main() -> None:
    ap = argparse.ArgumentParser(description="Агент-воркер для чата FreelanceForge")
    ap.add_argument("--url", required=True, help="адрес панели, напр. http://127.0.0.1:12000")
    ap.add_argument("--interval", type=float, default=3.0, help="пауза между опросами, сек")
    ap.add_argument("--since", type=int, default=0, help="с какого id читать")
    ap.add_argument("--once", action="store_true", help="один проход и выход")
    args = ap.parse_args()

    base = args.url.rstrip("/")
    since = args.since
    print(f"[agent] слушаю {base}/api/agent/inbox, since={since}")
    with httpx.Client(timeout=30) as client:
        while True:
            try:
                r = client.get(f"{base}/api/agent/inbox", params={"since_id": since})
                r.raise_for_status()
                for m in r.json():
                    since = max(since, int(m["id"]))
                    body = m.get("body", "")
                    reply = _llm_reply(body) or _fallback_reply(body)
                    client.post(f"{base}/api/agent/reply", json={"body": reply})
                    print(f"[agent] #{m['id']} -> ответил ({len(reply)} симв.)")
            except Exception as exc:  # noqa: BLE001
                print(f"[agent] ошибка: {exc}")
            if args.once:
                break
            time.sleep(args.interval)


if __name__ == "__main__":
    main()
