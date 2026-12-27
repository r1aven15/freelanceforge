"""Генерация коммерческих предложений (cover letters) под конкретную вакансию."""

from __future__ import annotations

import re

from .config import settings
from .llm import llm
from .scoring import estimate_price

SYSTEM_PROMPT = (
    "Ты — сильный фриланс-исполнитель и переговорщик. Пишешь короткие, конкретные "
    "предложения, которые выигрывают заказы. Без воды, без лести, без выдуманных "
    "кейсов. Показываешь понимание задачи, даёшь план и цену, заканчиваешь вопросом."
)


def _lang(text: str) -> str:
    return "ru" if re.search(r"[а-яА-Я]", text or "") else "en"


def _template(job: dict, price: str, tone: str) -> str:
    title = job.get("title", "ваша задача")
    desc = (job.get("description") or "").strip()
    skills = ", ".join(settings.profile.skills[:6])
    lang = _lang(title + " " + desc)
    name = settings.profile.name

    gist = (desc[:240].rstrip(".") + "…") if len(desc) > 240 else desc.rstrip(".")
    gist = gist or "нужно закрыть задачу под ключ"
    if lang == "ru":
        body = (
            f"Здравствуйте! По задаче «{title}».\n\n"
            f"Понял суть: {gist}.\n\n"
            "Как я это сделаю:\n"
            "1. Уточню 2–3 ключевых требования и критерии готовности.\n"
            "2. Соберу рабочий результат и покажу промежуточную версию.\n"
            "3. Доведу по вашим правкам и сдам с короткой инструкцией.\n\n"
            f"Мой стек: {skills}. Работаю быстро и прозрачно: фиксируем объём — "
            f"фиксируем цену.\n\n"
            f"Предлагаю {price} и старт в течение 24 часов. "
            "Подскажите, какой результат для вас главный в первую очередь?"
        )
    else:
        body = (
            f"Hi! Regarding “{title}”.\n\n"
            f"My read: {desc[:220].rstrip('.') + '…' if len(desc) > 220 else desc or 'you need this shipped end to end'}.\n\n"
            "How I'll deliver:\n"
            "1. Confirm 2–3 must-have requirements and acceptance criteria.\n"
            "2. Build a working first version and share a preview.\n"
            "3. Iterate on your feedback and hand over with a short guide.\n\n"
            f"Stack: {skills}. Clear scope — clear price.\n\n"
            f"My quote: {price}, start within 24h. "
            "What's the single most important outcome for you?"
        )

    if tone == "concise":
        body = body.split("\n\n")[0] + "\n\n" + body.split("\n\n")[-1]
    elif tone == "friendly":
        body = "Привет! 🙂 " + body if lang == "ru" else "Hey! 🙂 " + body
    return body


def generate_proposal(job: dict, tone: str = "professional") -> dict:
    price = estimate_price(job, job.get("score_detail"))
    if llm.online:
        prompt = (
            f"{SYSTEM_PROMPT}\n\n"
            f"Исполнитель: {settings.profile.name} — {settings.profile.tagline}\n"
            f"Навыки: {', '.join(settings.profile.skills)}\n"
            f"Цена-ориентир: {price}\n\n"
            f"Вакансия:\nЗаголовок: {job.get('title','')}\n"
            f"Описание: {job.get('description','')[:2000]}\n"
            f"Бюджет: {job.get('budget','')}\n\n"
            "Напиши предложение заказчику (120-180 слов), на языке вакансии. "
            "Структура: зацепка → понимание задачи → мини-план → цена и срок → вопрос. "
            "Верни только текст предложения."
        )
        text = llm.chat([{"role": "user", "content": prompt}], temperature=0.7)
        if text:
            return {"body": text, "price": price, "tone": tone, "engine": "llm"}
    return {"body": _template(job, price, tone), "price": price, "tone": tone, "engine": "template"}
