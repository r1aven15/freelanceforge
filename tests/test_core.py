"""Тесты офлайн-логики (без моков): scoring, proposals, delivery."""

from freelanceforge import scoring, proposals, delivery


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
    job = _job("x", "", "500 USD")
    price = scoring.estimate_price(job, {"budget_value": 500})
    assert "USD" in price
    assert "350" in price or "475" in price


def test_proposal_template_offline():
    p = proposals.generate_proposal(_job("Лендинг", "нужен сайт", "600 USD"))
    assert p["engine"] in ("template", "llm")
    assert "Лендинг" in p["body"]
    assert p["price"]


def test_recommend_skills_russian():
    skills = delivery.recommend_skills(_job("Telegram-бот", "приём заявок"))
    assert "tdd" in skills and "implement" in skills


def test_build_brief_has_dod():
    brief = delivery.build_brief({"id": 1, "title": "Тест", "client": "A", "price": "100"},
                                 _job("Тест", "описание"))
    assert "Критерии готовности" in brief
    assert "Рекомендуемые скиллы" in brief
