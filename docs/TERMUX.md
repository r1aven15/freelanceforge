# Запуск на телефоне (Android + Termux), без компьютера

Цель: управлять студией прямо с телефона. Основной интерфейс — **Telegram-бот**
(работает где угодно, нужен только интернет). Веб-панель опциональна.

## 1. Поставить Termux и Python

Ставьте Termux из **F-Droid** (версия из Google Play устарела).

```bash
pkg update -y && pkg upgrade -y
pkg install -y python git
```

## 2. Взять проект и лёгкие зависимости

```bash
git clone https://github.com/r1aven15/freelanceforge
cd freelanceforge
pip install -r requirements-lite.txt      # это только httpx — ставится легко
```

> Полная веб-панель (FastAPI/pydantic) на Termux ставится тяжелее (нужен Rust).
> Для телефона она не обязательна — хватает бота. Если хотите и панель, см. раздел
> «Веб-панель на Termux» ниже.

## 3. Прописать токен бота

```bash
echo 'TELEGRAM_BOT_TOKEN=ваш_токен' >> .env
```

## 4. Запустить бота

```bash
python run.py telegram
```

Откройте своего бота в Telegram и отправьте **/start**. Бот ответит и запомнит
ваш `chat_id` — уведомления пойдут в этот чат.

## Команды бота

| Команда | Что делает |
|---------|-----------|
| `/start`, `/help` | приветствие и список команд |
| `/status` | сводка: заказы, предложения, проекты, LLM, OpenHands |
| `/jobs` | топ заказов по оценке |
| `/ingest` | собрать свежие заказы (RSS) |
| `/autopilot` | собрать → оценить → предложения |
| `/proposals` | последние предложения |
| `/id` | ваш chat_id |

Любой другой текст уходит агенту: бот ответит и сохранит в общий чат.

## Чтобы не засыпало и работало фоном

```bash
pkg install -y tmux
termux-wake-lock
tmux new -s forge
# внутри tmux:
python run.py telegram
# выйти из tmux, не убивая процесс: Ctrl+B, затем D
```

Вернуться: `tmux attach -t forge`.

Автозапуск при включении телефона — приложение **Termux:Boot** (из F-Droid):
положите скрипт `~/.termux/boot/forge.sh` с содержимым:
```bash
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
cd ~/freelanceforge && python run.py telegram >> ~/forge.log 2>&1
```
и `chmod +x ~/.termux/boot/forge.sh`.

## Важно: один экземпляр

Telegram разрешает только один `getUpdates` на бота. Не запускайте бота
одновременно на телефоне и ещё где-то — будет конфликт (409). Держите один.

## Веб-панель на Termux (опционально)

```bash
pkg install -y rust binutils
pip install -r requirements.txt
python run.py serve        # http://127.0.0.1:12000 — открыть в браузере телефона
```
Если сборка pydantic падает — панель просто не нужна: бот даёт всё то же самое.

## Бесплатная LLM для качества текстов (опционально)

Офлайн-эвристики работают и без неё. Чтобы ответы/предложения были умнее,
подключите бесплатный OpenAI-совместимый шлюз (например, Groq/OpenRouter free):

```bash
echo 'LLM_BASE_URL=https://api.groq.com/openai/v1' >> .env
echo 'LLM_API_KEY=ваш_ключ' >> .env
echo 'LLM_MODEL=llama-3.1-8b-instant' >> .env
```
