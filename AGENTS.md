# AGENTS.md — память репозитория FreelanceForge

## Что это
Пульт фрилансера: сбор разовых заказов (RSS) → квалификация → отклики →
задание для ИИ-исполнителя (чат Freebuff) → сдача и учёт. Основной интерфейс —
статическое приложение `site/` на GitHub Pages (без сервера и ключей). Сервер
(FastAPI) — необязателен: RSS в SQLite, Telegram-бот, `/api/*`.

## Стек
- Python 3.12+, FastAPI + Uvicorn, SQLite (stdlib `sqlite3`, без ORM)
- Frontend: ванильный HTML/CSS/JS в `site/`, без сборки и CDN
- Внешние зависимости: `fastapi, uvicorn[standard], httpx, feedparser, pydantic`

## Команды
```bash
pip install -r requirements.txt
python run.py serve            # http://127.0.0.1:12000, отдаёт site/
python run.py seed             # демо-заказы
python run.py ingest           # RSS (3 ленты с разовыми заказами)
python run.py score            # оценка новых
python run.py propose --min-score 45
python run.py autopilot --top 5
python run.py deliver <id>
python run.py skills
python run.py telegram                    # Telegram-бот (телефон/Termux)
python scripts/fetch_jobs.py              # собрать site/jobs.json (так делает Actions)
docker compose up --build
python scripts/agent_worker.py --url http://127.0.0.1:12000   # воркер чата
```

## Тесты
`make test` (pytest). Проверяйте офлайн-ветки: `rules`, `scoring`, `proposals`,
`delivery`, API.

## Конвенции
- Комментарии и UI — на русском; код и идентификаторы — на английском.
- Минимум зависимостей. Новую библиотеку добавляйте только при явной пользе.
- LLM всегда опционален: любой вызов `llm.chat()` должен иметь офлайн-фолбэк.
- Деньги/цены — через `rules.parse_budget` и `scoring.estimate_price`; валюта
  заказа сохраняется, пересчёт в доллары — по `rules.RATES_TO_USD`.
- Стоп-темы, тематики, валюты — в `freelanceforge/rules.py`. Те же правила
  продублированы в `site/app.js` (для работы без сервера) — меняйте оба места.
- Секреты только в `.env` (в `.gitignore`), никогда в коде/репозитории.

## Ключевые модули
- `freelanceforge/rules.py` — стоп-темы, тематики, бюджет с валютой, свежесть (stdlib).
- `freelanceforge/scoring.py` — оценка 0–100 + стоп-темы + цена в валюте заказа.
- `freelanceforge/proposals.py` — отклик (LLM/шаблон).
- `freelanceforge/delivery.py` — `SKILL_MAP`, `build_brief` с полным текстом заказа.
- `freelanceforge/autopilot.py` — единый автопилот (API, бот, CLI).
- `freelanceforge/api.py` — REST + раздача `site/` + опциональный `FFORGE_API_TOKEN`.
- `freelanceforge/notify.py` — Telegram (no-op без токена).
- `scripts/fetch_jobs.py` — сбор `site/jobs.json` для GitHub Pages (stdlib).
- `scripts/agent_worker.py` — внешний воркер чата через `/api/agent/*`.
- `site/` — единственный интерфейс: `app.js` (правила, оценка, шаблоны, задания),
  `app-ui.js` (действия, модалки), `app-views.js` (экраны, события).
- `docs/HOW_IT_WORKS.md` — как всё устроено.

## Важно
- Не добавлять авто-отправку откликов на площадки (нарушает ToS). Только подготовка.
- Лента — только разовые заказы; постоянные вакансии не подключать.
- RSS-сбой не должен ронять ingestion (каждая лента в try/except).
- OpenHands убран; исполнитель — внешний ИИ (чат Freebuff).
