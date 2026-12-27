"""Квалификация вакансий: насколько задача подходит профилю и стоит ли браться."""

from __future__ import annotations

import re

from .config import settings
from .llm import llm

RED_FLAGS = {
    "unpaid": "Бесплатный тест/работа",
    "free test": "Бесплатный тест",
    "test task unpaid": "Неоплачиваемое тестовое",
    "no budget": "Нет бюджета",
    "for exposure": "Оплата «за портфолио»",
    "asap cheap": "Срочно и дёшево",
    "rev-share": "Оплата долей в проекте",
    "equity only": "Только доля в проекте",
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
    return f"{job.get('title','')} {job.get('description','')}".lower()


def _synonym_hits(text: str) -> list[str]:
    hits: list[str] = []
    for token, skills in RU_SYNONYMS.items():
        # латинские токены — по границе слова, кириллические — по вхождению
        if token.isascii():
            found = re.search(rf"\b{re.escape(token)}\b", text)
        else:
            found = token in text
        if found:
            hits.extend(skills)
    return hits


def _parse_budget(budget: str) -> float | None:
    if not budget:
        return None
    nums = re.findall(r"\d[\d,.\s]*", str(budget))
    vals = []
    for n in nums:
        n = n.replace(" ", "").replace(",", "")
        try:
            vals.append(float(n))
        except ValueError:
            continue
    return max(vals) if vals else None


def heuristic_score(job: dict) -> dict:
    text = _text(job)
    skills = settings.profile.skills
    matched, weak = [], []
    for s in skills:
        # границы слова, чтобы "excel" не матчился в "excellent"
        if re.search(rf"\b{re.escape(s.lower())}\b", text):
            (weak if s.lower() in STOP_SKILLS else matched).append(s)
    for s in _synonym_hits(text):
        if s in skills and s not in matched:
            matched.append(s)

    base = 35.0
    base += min(len(matched) * 12, 48)
    base += min(len(weak) * 4, 12)

    budget_val = _parse_budget(job.get("budget", ""))
    reasons = [f"Совпало навыков: {len(matched)} ({', '.join(matched[:6]) or '—'})"]
    if budget_val is not None:
        if budget_val >= settings.profile.min_budget * 3:
            base += 12
            reasons.append(f"Бюджет выше цели ({budget_val:.0f} {settings.profile.currency})")
        elif budget_val < settings.profile.min_budget:
            base -= 20
            reasons.append(f"Бюджет ниже минимума ({budget_val:.0f})")
        else:
            base += 4
            reasons.append(f"Бюджет в норме ({budget_val:.0f})")

    flags = [msg for key, msg in RED_FLAGS.items() if key in text]
    if flags:
        base -= 15 * len(flags)
        reasons.extend(f"Красный флаг: {f}" for f in flags)

    score = max(0, min(100, round(base)))
    return {
        "score": score,
        "matched": matched,
        "weak": weak,
        "reasons": reasons,
        "red_flags": flags,
        "budget_value": budget_val,
        "engine": "heuristic",
        "verdict": _verdict(score),
    }


def _verdict(score: int) -> str:
    if score >= 70:
        return "брать"
    if score >= 45:
        return "рассмотреть"
    return "пропустить"


def score_job(job: dict) -> dict:
    if llm.online:
        prompt = (
            "Ты — операционный директор AI-фриланс-студии. Оцени вакансию по 100-балльной "
            "шкале: насколько она подходит под профиль и стоит ли браться.\n"
            f"Профиль навыков: {', '.join(settings.profile.skills)}.\n"
            f"Минимальный бюджет: {settings.profile.min_budget} {settings.profile.currency}.\n\n"
            f"Вакансия:\nЗаголовок: {job.get('title','')}\n"
            f"Описание: {job.get('description','')[:2000]}\n"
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


def estimate_price(job: dict, score_detail: dict | None = None) -> str:
    budget_val = (score_detail or {}).get("budget_value") or _parse_budget(job.get("budget", ""))
    rate = settings.profile.hourly_rate
    if budget_val:
        # Предлагаем 70-90% от бюджета заказчика, но не ниже почасовой ставки * 3.
        low = max(budget_val * 0.7, rate * 3)
        high = max(budget_val * 0.95, low)
        return f"{low:.0f}–{high:.0f} {settings.profile.currency}"
    return f"от {rate*3:.0f} {settings.profile.currency} (оценка)"
