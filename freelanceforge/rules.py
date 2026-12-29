"""Правила разбора заказов: стоп-темы, тематики, бюджет с валютой, свежесть.

Только stdlib — этот модуль используют и сервер, и скрипт сбора ленты
(scripts/fetch_jobs.py) в GitHub Actions. Такие же правила продублированы
в site/app.js (там — для работы без сервера).
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

# Курсы «примерно, к доллару». Меняются редко; при желании правьте здесь.
RATES_TO_USD: dict[str, float] = {
    "USD": 1.0,
    "EUR": 1.08,
    "GBP": 1.27,
    "RUB": 0.011,
    "UAH": 0.024,
    "KZT": 0.002,
    "BYN": 0.30,
    "INR": 0.012,
    "PLN": 0.25,
    "CZK": 0.043,
    "CAD": 0.73,
    "AUD": 0.66,
}

# Стоп-темы: такие заказы не берём (не наш профиль, офлайн, серая зона).
# ключ: (подпись, [подстроки для поиска в нижнем регистре])
STOP_TOPICS: dict[str, tuple[str, list[str]]] = {
    "video": (
        "видео, монтаж, озвучка",
        ["видеомонтаж", "видео монтаж", "монтаж видео", "видеоролик", "видео для",
         "снять видео", "reels", "тикток", "tiktok", "shorts", "ютуб", "youtube",
         "озвучк", "диктор", "субтитр", "нарезчик", "twitch", "видеомонтажёр",
         "видеомонтажер", "рілсмейкер", "монтажер", "монтажёр", "аниматор",
         "аніматор", "adobe animate", "motion designer", "моушн", "съёмк", "съемк"],
    ),
    "ads": (
        "реклама и таргетинг",
        ["таргет", "meta ads", "facebook ads", "google ads", "директ-менеджер",
         "директ менеджер", "директолог", "рекламн", "smm", "продвижен",
         "привлечение трафика", "лидогенерат", "лидогенерац", "контекстная реклама", "adwords"],
    ),
    "1c": (
        "1С, бухгалтерия, юристы",
        ["1с", "1c ", "бухгалтер", "налогов", "юридич", "юрист", "кадров",
         "отчетност", "отчётност", "аудит приказа", "флп ", "фоп ", "нотариус",
         "наследственн", "пожарной сигнализац", "строительн", "подписать раздел",
         "опрос", "иллюстратор", "мебел", "шкаф", "кроват", "металлическ", "теплового насос", "evco"],
    ),
    "offline": (
        "офлайн или личное присутствие",
        ["одесс", "гафер", "студийного света", "в офисе", "наш офис", "офлайн",
         "личное присутствие", "с проживанием", "бортів", "борта човна"],
    ),
    "grey": (
        "серая зона (отзывы, накрутка, ссылки)",
        ["отзыв на гугл", "гугл-отзыв", "гугл отзыв", "отзывы на гугл", "накрутк",
         "крауд", "посилання", "проставить ссылки", "размещение 20", "размещение ссылок",
         "написание отзывов", "отзывы для", "репутац", "відгук", "управління репутацією"],
    ),
    "manager": (
        "менеджеры, продюсеры, HR",
        ["менеджер по", "продюсер", "рекрутер", "кадровую стратег", "менеджер по общению",
         "продюсера", "креативного партнера"],
    ),
    "cad": (
        "чертежи, CAD и 3D",
        ["autocad", "solidworks", "компас-3d", "3d-моделирован", "3d моделирован",
         "3d-модели", "чертеж", "чертёж", "силового набора", "фотокниг"],
    ),
}

# Тематики, которые нам подходят: ключ -> (подпись, [подстроки]).
CATS: dict[str, tuple[str, list[str]]] = {
    "web": (
        "сайты и лендинги",
        ["лендинг", "landing", "сайт", "website", "веб", "wordpress", "woocommerce",
         "tilda", "тильда", "верстк", "html", "css", "webflow", "shopify", "frontend",
         "react", "vue", "joomla", "opencart", "интернет-магазин", "веб-сайт"],
    ),
    "bot": (
        "боты и Telegram",
        ["бот", "telegram", "телеграм", "bot", "чат-бот", "чатбот", "whatsapp",
         "mini app", "mini-app", "мини-приложен"],
    ),
    "automation": (
        "автоматизация, парсинг, таблицы",
        ["автоматизац", "automation", "парсинг", "парсер", "scraping", "parser",
         "скрипт", "script", "n8n", "zapier", "make.com", "интеграц", "інтеграц",
         "integration", "api", "выгрузк", "excel", "google sheets", "таблиц",
         "дашборд", "dashboard", "свести", "no-code", "nocode", "платформ", "данные", "даних"],
    ),
    "texts": (
        "тексты, SEO, документы",
        ["текст", "копирайт", "copywriting", "seo", "статья", "статт", "article", "контент",
         "content", "редакт", "документ", "презентац", "presentation", "описание товар"],
    ),
    "design": (
        "дизайн и логотипы",
        ["дизайн", "design", "figma", "логотип", "logo", "брендинг", "баннер", "banner", "ui/ux"],
    ),
    "ai": (
        "ИИ и нейросети",
        ["ии-агент", "ai-агент", "нейросет", "gpt", "chatgpt", "llm", "искусственн",
         "ai ", "штучний інтелект", "искусственный интеллект"],
    ),
}

_CUR_SIGNS: list[tuple[str, str]] = [
    ("UAH", r"грн|uah|₴"),
    ("RUB", r"руб|rub|₽|р\.?(?=\s|$)"),
    ("USD", r"usd|\$|долл"),
    ("EUR", r"eur|€|евро"),
    ("GBP", r"gbp|£|фунт"),
    ("KZT", r"kzt|₸|тенге"),
    ("BYN", r"byn|бел\.? руб"),
    ("INR", r"inr|₹|rs\.?"),
    ("PLN", r"pln|zł|zl(?=\s|$)"),
    ("CZK", r"czk|kč"),
    ("CAD", r"cad|c\$"),
    ("AUD", r"aud|a\$"),
]


def _low(text: str | None) -> str:
    return (text or "").lower()


def _hit(t: str, w: str) -> bool:
    """Поиск слова. Короткие слова (<=4 букв) — с границей слева, чтобы
    «бот» не находился в «доработке», а «ии» и «1с» — ещё и справа."""
    if 0 < len(w) <= 4 and re.match(r"[a-zа-яё0-9]", w[0]):
        pat = r"(?<![a-zа-яё0-9])" + re.escape(w)
        if len(w) <= 3 and w not in ("бот", "веб"):
            pat += r"(?![a-zа-яё0-9])"
        return re.search(pat, t) is not None
    return w in t


def stop_hits(text: str | None) -> list[str]:
    """Подписи сработавших стоп-тем."""
    t = _low(text)
    return [label for _key, (label, words) in STOP_TOPICS.items() if any(_hit(t, w) for w in words)]


def detect_cats(text: str | None) -> list[str]:
    """Подписи подходящих тематик, в которых встречается заказ."""
    t = _low(text)
    return [label for _key, (label, words) in CATS.items() if any(_hit(t, w) for w in words)]


def parse_budget(text: str | None) -> dict | None:
    """Достать бюджет из строки: сумма, валюта, примерная сумма в долларах.

    Понимает «1500UAH», «1 500 грн», «$100», «Budget: $10 - $200», «от 300 USD».
    Берёт наибольшее число в строке. Валюта — по знаку рядом или в строке.
    """
    s = (text or "").strip()
    if not s:
        return None
    nums = re.findall(r"\d[\d\s\u00a0.,]*", s)
    vals: list[float] = []
    for n in nums:
        n = n.replace("\u00a0", " ").strip(" .,")
        # «1 500» -> 1500, «1,500» -> 1500, «1.5» -> 1.5
        if re.fullmatch(r"\d{1,3}(?:[ .,]\d{3})+", n):
            n = re.sub(r"[ .,]", "", n)
        elif "," in n and "." not in n:
            n = n.replace(",", ".")
        try:
            vals.append(float(n))
        except ValueError:
            continue
    if not vals:
        return None
    amount = max(vals)
    low = s.lower()
    cur = ""
    for code, pat in _CUR_SIGNS:
        if re.search(pat, low):
            cur = code
            break
    if not cur:
        if "zlot" in low:
            cur = "PLN"
        else:
            cur = "USD"  # валюта не указана — считаем долларами
    rate = RATES_TO_USD.get(cur, 1.0)
    return {"amount": amount, "currency": cur, "usd": round(amount * rate, 2)}


def to_usd(amount: float, currency: str) -> float:
    return amount * RATES_TO_USD.get((currency or "USD").upper(), 1.0)


def parse_date(value: str | None) -> datetime | None:
    """Понять дату публикации: RFC 822 (RSS) или ISO."""
    s = (value or "").strip()
    if not s:
        return None
    try:
        dt = parsedate_to_datetime(s)
        if dt is not None:
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError, IndexError):
        pass
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def age_days(value: str | None, now: datetime | None = None) -> float | None:
    dt = parse_date(value)
    if dt is None:
        return None
    now = now or datetime.now(timezone.utc)
    return (now - dt).total_seconds() / 86400.0
