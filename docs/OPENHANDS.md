# Подключение OpenHands по IP (бесплатно, self-hosted)

Цель: агент **видит чат FreelanceForge, может писать в него и получать ответы**,
а также автоматически выполняет проекты по брифу. Всё — по IP локальной сети,
без платных облаков.

## Вариант A. Готовый мост через API (работает всегда)

FreelanceForge хранит переписку в таблице `messages`. Любой агент может:

| Действие | Запрос |
|----------|--------|
| Прочитать новые сообщения пользователя | `GET  http://IP:12000/api/agent/inbox?since_id=0` |
| Ответить в чат | `POST http://IP:12000/api/agent/reply` `{"body": "..."}` |
| Посмотреть весь чат | `GET  http://IP:12000/api/chat` |

Это и есть «агент видит этот чат и пишет сюда» — без привязки к конкретной
модели. В комплекте есть готовый воркер `scripts/agent_worker.py`, который
крутится где угодно (другой ПК в сети) и отвечает на сообщения:

```bash
# на машине агента, IP панели — 192.168.1.50
python scripts/agent_worker.py --url http://192.168.1.50:12000 --interval 3
```

Он читает входящие и отвечает (через локальную LLM, если задан `LLM_BASE_URL`,
иначе — структурным ответом). Это бесплатно и по IP.

## Вариант B. Авто-пересылка в OpenHands agent-server

Если у вас поднят OpenHands agent-server, укажите его адрес в `.env`:

```env
OPENHANDS_BASE_URL=http://192.168.1.50:3000
OPENHANDS_API_KEY=            # если сервер требует токен
```

Что произойдёт:
- Сообщение из вкладки **Чат** уйдёт в agent-server (`POST /api/conversations`,
  при повторных — `POST /api/conversations/{id}/messages`).
- Кнопка **↻ Ответы** (или `POST /api/chat/poll`) заберёт ответы агента обратно в чат.
- При сборке брифа (`/api/projects/{id}/deliver`) задача сразу уходит агенту.

Точные пути agent-server зависят от версии. Если у вас другие — поправьте
`freelanceforge/agent_bridge.py` (методы `dispatch` и `poll`). Ошибка сети не
ломает чат: сообщение всё равно сохраняется локально.

## Как поднять сам OpenHands (бесплатно, docker)

Общий принцип (актуальные команды — в документации OpenHands,
https://docs.openhands.dev):

```bash
# пример: запуск agent-server локально, доступен по IP в вашей сети
docker run -d --name openhands-agent \
  -p 3000:3000 \
  -v /var/run/docker.sock:/var/run/docker.sock \
  <образ openhands agent-server>
```

Затем в панели FreelanceForge пропишите `OPENHANDS_BASE_URL=http://<IP>:3000`.
Проверка: вкладка **Чат** → статус «OpenHands: http://…» зелёный.

> Почему по IP, а не облако: облачный вариант платный и требует интернета.
> Локальный agent-server работает на вашем железе и в вашей сети — бесплатно.

## Проверить, что мост жив

```bash
# статус мостов
curl http://IP:12000/api/agent/status

# написать в чат от имени агента
curl -X POST http://IP:12000/api/agent/reply \
  -H 'Content-Type: application/json' \
  -d '{"body":"Привет! Я агент, готов к работе."}'
```

## Telegram (уведомления, бесплатно)

1. `@BotFather` → `/newbot` → получите токен.
2. Напишите боту любое сообщение, откройте
   `https://api.telegram.org/bot<TOKEN>/getUpdates` и возьмите `chat.id`.
3. В `.env`:
   ```env
   TELEGRAM_BOT_TOKEN=...
   TELEGRAM_CHAT_ID=...
   ```
4. Проверка: `POST /api/notify/test` (или кнопка в будущем). Уведомления приходят
   на «Автопилот» и на готовые предложения.

## Безопасность

- Панель и агент общаются по вашему IP в локальной сети. Не публикуйте порт в
  интернет без пароля/реверс-прокси.
- Секреты (`LLM_API_KEY`, `TELEGRAM_BOT_TOKEN`, `OPENHANDS_API_KEY`) — только в
  `.env`, он в `.gitignore`.
