# AGENTS.md — память репозитория FreelanceForge

## Что это
Self-hosted AI-студия для фриланса: сбор заказов (RSS) → квалификация →
предложения → бриф для OpenHands-агента → проверка → сдача. Всё бесплатно,
работает офлайн (эвристики) или с любой OpenAI-совместимой LLM.

## Стек
- Python 3.12+, FastAPI + Uvicorn, SQLite (stdlib `sqlite3`, без ORM)
- Frontend: ванильный HTML/CSS/JS в `web/`, без сборки и CDN
- Внешние зависимости: `fastapi, uvicorn[standard], httpx, feedparser, pydantic`

## Команды
```bash
pip install -r requirements.txt
python run.py serve            # http://localhost:12000
python run.py seed             # демо-заказы
python run.py ingest           # RSS
python run.py score            # оценка новых
python run.py propose --min-score 45
python run.py autopilot --top 5
python run.py deliver <id>
python run.py skills
docker compose up --build
```

## Тесты
`make test` (pytest). Тестов пока мало — при добавлении логики scoring/proposals
пишите тесты на реальных функциях (без моков LLM: проверяйте офлайн-ветку).

## Конвенции
- Комментарии и UI — на русском; код и идентификаторы — на английском.
- Минимум зависимостей. Новую библиотеку добавляйте только при явной пользе.
- LLM всегда опционален: любой вызов `llm.chat()` должен иметь офлайн-фолбэк.
- Деньги/цены — через `scoring.estimate_price`, не хардкодьте в других местах.
- Секреты только в `.env` (в `.gitignore`), никогда в коде/репозитории.

## Ключевые модули
- `freelanceforge/db.py` — схема и доступ к SQLite (jobs, proposals, projects, events, settings).
- `freelanceforge/scoring.py` — оценка 0–100 + красные флаги + цена.
- `freelanceforge/proposals.py` — генерация cover letter (LLM/шаблон).
- `freelanceforge/delivery.py` — `SKILL_MAP`, `build_brief`, отправка в OpenHands.
- `freelanceforge/api.py` — REST + раздача `web/`.
- `skills/catalog.json` — 50 скиллов (источник правды для UI и `/api/skills`).

## Важно
- Не добавлять авто-отправку откликов на площадки (нарушает ToS). Только подготовка.
- RSS-сбой не должен ронять ingestion (каждая лента в try/except).
