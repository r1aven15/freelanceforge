"""Тесты офлайн-логики (без моков): rules, scoring, proposals, delivery."""

from freelanceforge import delivery, proposals, rules, scoring


def _job(title, desc="", budget=""):
    return {"title": title, "description": desc, "budget": budget}


def test_red_flags_drop_score():
    job = _job("Сделайте бесплатно", "Нужен бесплатный тест, for exposure, no budget")
    d = scoring.heuristic_score(job)
    assert d["score"] <= 30
    assert d["verdict"] == "пропустить"
    assert d["red_flags"]


def test_russian_synonym_matches_landing():
    d = scoring.heuristic_score(_job("Лендинг для SaaS", "адаптивный сайт с формой"))
    assert "landing page" in d["matched"]
    assert "web" in d["matched"]
    assert d["score"] >= 45


def test_excel_word_boundary_not_in_excellent():
    d = scoring.heuristic_score(_job("Excellent opportunity", "great team culture"))
    assert "excel" not in d["matched"]


def test_excel_real_match():
    d = scoring.heuristic_score(_job("Excel отчёт", "свести таблицы в Excel"))
    assert "excel" in d["matched"]


def test_high_budget_raises_score():
    low = scoring.heuristic_score(_job("Python скрипт", "автоматизация", "50 USD"))
    high = scoring.heuristic_score(_job("Python скрипт", "автоматизация", "1500 USD"))
    assert high["score"] > low["score"]


def test_estimate_price_from_budget():
    price = scoring.estimate_price(_job("x", "", "500 USD"), {"budget_value": 500})
    assert "USD" in price
    assert "350" in price or "475" in price


def test_estimate_price_uah_not_dollars():
    """1500UAH ≈ $36, а не 1500 долларов."""
    job = _job("Парсинг", "", "1500UAH")
    price = scoring.estimate_price(job)
    assert "UAH" in price and "USD" not in price
    d = scoring.heuristic_score(job)
    assert d["budget_currency"] == "UAH"
    assert d["budget_usd"] < 100


def test_parse_budget_formats():
    assert rules.parse_budget("1500UAH")["currency"] == "UAH"
    b = rules.parse_budget("Бюджет: 10 000 руб")
    assert b["currency"] == "RUB" and b["amount"] == 10000
    b = rules.parse_budget("$10 - $200")
    assert b["currency"] == "USD" and b["amount"] == 200
    assert rules.parse_budget("") is None


def test_stop_topic_video_lowered():
    d = scoring.heuristic_score(_job("Нужен видеомонтажёр для YouTube", "монтаж видео, reels"))
    assert d["stop_topics"]
    assert d["verdict"] == "не брать"
    assert d["score"] <= 25


def test_stop_topic_ads_and_1c():
    assert scoring.heuristic_score(_job("Таргетолог Meta Ads", ""))["verdict"] == "не брать"
    assert scoring.heuristic_score(_job("Разработчик 1С", "доработка конфигурации"))["verdict"] == "не брать"


def test_regular_gig_not_stopped():
    d = scoring.heuristic_score(_job("Telegram-бот для записи клиентов",
                                     "Нужен бот с оплатой, Python, интеграция с Google Sheets"))
    assert not d["stop_topics"]
    assert "боты и Telegram" in d["categories"]
    assert d["verdict"] in ("брать", "рассмотреть")


def test_proposal_template_offline():
    p = proposals.generate_proposal(_job("Лендинг", "нужен сайт", "600 USD"))
    assert p["engine"] in ("template", "llm")
    assert "Лендинг" in p["body"]
    assert p["price"]


def test_recommend_skills_russian():
    skills = delivery.recommend_skills(_job("Telegram-бот", "приём заявок"))
    assert "tdd" in skills and "implement" in skills


def test_build_brief_has_full_text_and_dod():
    long_desc = "Полное описание задачи. " * 40
    brief = delivery.build_brief({"id": 1, "title": "Тест", "client": "A", "price": "100"},
                                 _job("Тест", long_desc))
    assert "Критерии готовности" in brief
    assert "Рекомендуемые скиллы" in brief
    assert long_desc.strip() in brief
