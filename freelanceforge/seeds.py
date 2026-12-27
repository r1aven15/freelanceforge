"""Демо-данные, чтобы интерфейс был живым даже без интернета."""

from __future__ import annotations

from . import db, ingestion

DEMO_JOBS = [
    {
        "title": "Лендинг для SaaS-продукта на React",
        "description": "Нужен современный адаптивный лендинг с анимациями, формой заявки и "
        "подключением к CRM. Есть готовый дизайн в Figma. Бюджет 600 USD, срок 10 дней.",
        "budget": "600 USD",
        "category": "web",
        "url": "demo://landing-saas",
    },
    {
        "title": "Telegram-бот для приёма заявок с интеграцией Google Sheets",
        "description": "Бот принимает заявки, валидирует поля и пишет в Google Sheets, "
        "уведомляет менеджера. Python. Бюджет 250 USD.",
        "budget": "250 USD",
        "category": "bot",
        "url": "demo://tg-bot-sheets",
    },
    {
        "title": "Парсер маркетплейса + выгрузка в Excel",
        "description": "Собрать цены и остатки конкурентов раз в день, выгрузить в Excel, "
        "присылать отчёт в Telegram. Бюджет до 400 USD.",
        "budget": "400 USD",
        "category": "scraping",
        "url": "demo://market-parser",
    },
    {
        "title": "Автоматизация отчётов в Excel (макросы/скрипты)",
        "description": "Есть 5 выгрузок, нужно свести в один дашборд с формулами и "
        "автообновлением. Оплата 120 USD.",
        "budget": "120 USD",
        "category": "excel",
        "url": "demo://excel-reports",
    },
    {
        "title": "Нужен бесплатный тест на 3 дня, потом возможно заплатим",
        "description": "Сделайте, пожалуйста, прототип бесплатно, оплата за портфолио и "
        "возможное сотрудничество. No budget, for exposure.",
        "budget": "0",
        "category": "web",
        "url": "demo://red-flag",
    },
]


def seed_demo() -> dict:
    db.init_db()
    added = 0
    for job in DEMO_JOBS:
        j = {**job, "source": "demo", "external_id": job["url"], "posted_at": db.now(), "raw": ""}
        if ingestion.insert_job(j):
            added += 1
    if added:
        db.log_event("seed", f"Добавлено демо-заказов: {added}")
    return {"added": added, "total": len(DEMO_JOBS)}
