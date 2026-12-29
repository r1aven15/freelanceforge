"""Квалификация заказов: подходит ли заказ профилю и стоит ли браться."""

from __future__ import annotations

import re

from . import rules
from .config import settings

RED_FLAGS = {
    "unpaid": "Бесплатный тест/работа",
    "free test": "Бесплатный тест",
    "test task unpaid": "Неоплачиваемое тестовое",
    "no budget": "Нет бюджета",
    "for exposure": "Оплата «за портфолио»",
    "asap cheap": "Срочно и дёшево",
    "rev-share": "Оплата долей в проекте",
    "equity only": "Только доля в проекте",
    "бесплатн": "Бесплатно",
    "без оплаты": "Без оплаты",
}

STOP_SKILLS = {"ai", "api", "web"}  # слишком общие — считаем полвеса

# Русские слова -> канонические навыки профиля (чтобы матчить русские заказы).
RU_SYNONYMS: dict[str, list[str]] = {
    "лендинг": ["landing page", "web", "design"],
    "сайт": ["web"],
    "верстк": ["web", "html", "css"],
    "бот": ["telegram bot"],
    "телеграм": ["telegram bot"],
    "парсер": ["scraping"],
    "парсинг": ["scraping"],
    "спарсить": ["scraping"],
    "excel": ["excel"],
    "таблиц": ["excel"],
    "автоматизац": ["automation"],
    "скрипт": ["automation", "python"],
    "питон": ["python"],
    "нейросет": ["ai integration", "chatgpt"],
    "ии-агент": ["ai integration"],
    "текст": ["copywriting"],
    "копирайт": ["copywriting"],
    "презентац": ["presentation"],
    "документ": ["documents"],
    "дизайн": ["design"],
    "аналитик": ["data analysis"],
    "данн": ["data analysis"],
    "seo": ["seo"],
}


def _text(job: dict) -> str:
    return f"{job.get('title','')} {job.get('description','')}"


def _synonym_hits(text: str) -> list[str]:
    t = text.lower()
    hits: list[str] = []
    for token, skills in RU_SYNONYMS.items():
        if token.isascii():
            found = re.search(rf"\b{re.escape(token)}\b", t)
        else:
            found = token in t
        if found:
            hits.extend(skills)
    return hits


def _verdict(score: int, stopped: bool = False) -> str:
    if stopped:
        return "не брать"
    if score >= 70:
        return "брать"
    if score >= 45:
        return "рассмотреть"
    return "пропустить"


def heuristic_score(job: dict) -> dict:
    text = _text(job)
    low = text.lower()
    skills = settings.profile.skills
    matched, weak = [], []
    for s in skills:
        # границы слова, чтобы "excel" не матчился в "excellent"
        if re.search(rf"\b{re.escape(s.lower())}\b", low):
            (weak if s.lower() in STOP_SKILLS else matched).append(s)
    for s in _synonym_hits(text):
        if s in skills and s not in matched and s not in weak:
            matched.append(s)

    cats = rules.detect_cats(text)
    stops = rules.stop_hits(text)
    budget = rules.parse_budget(job.get("budget", "")) or rules.parse_budget(text[:1200])

    base = 35.0
    base += min(len(matched) * 11, 44)
    base += min(len(weak) * 4, 8)
    if cats:
        base += 8
    reasons = [f"Совпало навыков: {len(matched)} ({', '.join(matched[:6]) or '—'})"]
    if cats:
        reasons.append("Тематики: " + ", ".join(cats))
    if budget:
        usd = budget["usd"]
        min_b = settings.profile.min_budget
        if usd >= min_b * 3:
            base += 10
            reasons.append(f"Бюджет выше цели ({budget['amount']:.0f} {budget['currency']} ≈ ${usd:.0f})")
        elif usd < min_b:
            base -= 15
            reasons.append(f"Бюджет ниже минимума ({budget['amount']:.0f} {budget['currency']} ≈ ${usd:.0f})")
        else:
            base += 4
            reasons.append(f"Бюджет в норме ({budget['amount']:.0f} {budget['currency']} ≈ ${usd:.0f})")

    flags = [msg for key, msg in RED_FLAGS.items() if key in low]
    if flags:
        base -= 15 * len(flags)
        reasons.extend(f"Красный флаг: {f}" for f in flags)
    if stops:
        reasons.extend(f"Стоп-тема: {s}" for s in stops)
        base = min(base, 25)

    score = max(0, min(100, round(base)))
    return {
        "score": score,
        "matched": matched,
        "weak": weak,
        "reasons": reasons,
        "red_flags": flags,
        "stop_topics": stops,
        "categories": cats,
        "budget": budget,
        "budget_value": budget["amount"] if budget else None,
        "budget_currency": budget["currency"] if budget else None,
        "budget_usd": budget["usd"] if budget else None,
        "engine": "heuristic",
        "verdict": _verdict(score, bool(stops)),
    }


def score_job(job: dict) -> dict:
    if llm_online():
        from .llm import llm

        prompt = (
            "Ты — операционный директор AI-фриланс-студии. Оцени заказ по 100-балльной "
            "шкале: насколько он подходит под профиль и стоит ли браться.\n"
            f"Профиль навыков: {', '.join(settings.profile.skills)}.\n"
            f"Минимальный бюджет: {settings.profile.min_budget} {settings.profile.currency}.\n\n"
            f"Заказ:\nЗаголовок: {job.get('title','')}\n"
            f"Описание: {job.get('description','')[:4000]}\n"
            f"Бюджет: {job.get('budget','')}\n\n"
            "Верни строго JSON: {\"score\": <0-100>, \"matched\": [..], "
            "\"reasons\": [..], \"red_flags\": [..], \"verdict\": \"брать|рассмотреть|пропустить\"}"
        )
        data = llm.json_chat([{"role": "user", "content": prompt}], temperature=0.2)
        if data and "score" in data:
            data["engine"] = "llm"
            data.setdefault("verdict", _verdict(int(data["score"])))
            return data
    return heuristic_score(job)


def llm_online() -> bool:
    from .llm import llm

    return llm.online


def estimate_price(job: dict, score_detail: dict | None = None) -> str:
    """Цена в валюте заказа; если валюты нет — в долларах по ставке профиля."""
    detail = score_detail or {}
    budget = detail.get("budget") or rules.parse_budget(job.get("budget", "")) \
        or rules.parse_budget((job.get("description") or "")[:1200])
    rate_usd = settings.profile.hourly_rate
    if budget:
        amount, cur = budget["amount"], budget["currency"]
        cheap = rules.to_usd(rate_usd * 2.5, "USD") / rules.RATES_TO_USD.get(cur, 1.0)
        high = max(amount * 0.95, cheap)
        low = min(max(amount * 0.7, cheap), high)
        if low >= high:
            return f"от {low:.0f} {cur}"
        return f"{low:.0f}–{high:.0f} {cur}"
    return f"от {rate_usd*3:.0f} {settings.profile.currency} (оценка)"
