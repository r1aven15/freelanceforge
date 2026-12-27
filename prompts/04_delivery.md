# 04 · Выполнение (delivery)

**Цель:** превратить выигранный заказ в рабочий результат силами ИИ-агента.

## Что происходит
`delivery.build_brief()` собирает подробный бриф из проекта и заказа:
цель, план по стадиям, рекомендуемые скиллы каталога, критерии готовности,
ограничения и формат сдачи. Бриф сохраняется в
`data/deliverables/<id>/BRIEF.md`. Если задан `OPENHANDS_BASE_URL`, задача
уходит в agent-server.

## Промт-бриф для OpenHands-агента

```
Ты — исполнитель FreelanceForge. Выполни проект по брифу ниже и сдай результат
по критериям готовности. Работай по стадиям, отчитывайся промежуточным
результатом, не выходи за согласованный объём.

{СОДЕРЖИМОЕ BRIEF.md}
```

## Стадии выполнения
1. **Уточнение** — `to-spec`, `grill-me`. Сформулируй цель и 2–3 вопроса.
2. **Планирование** — `writing-plans`, `to-tickets`. Задачи с DoD.
3. **Реализация** — `tdd`, `implement`, `prototype`.
4. **Проверка** — `verification-before-completion`, `webapp-testing`.
5. **Ревью** — `code-review`, `diagnosing-bugs`.
6. **Сдача** — `handoff`, README, передача.

## Рекомендуемые скиллы под тему
- Веб/лендинг: `frontend-design`, `web-design-guidelines`, `vercel-react-best-practices`, `shadcn`
- Боты/автоматизация: `tdd`, `implement`, `code-review`
- Парсинг: `agent-browser`, `browser-use`, `research`
- Документы/таблицы: `docx`, `pdf`, `xlsx`, `pptx`
- Тексты/SEO: `copywriting`, `seo-audit`

## Структура сдаваемого проекта
```
project/
├── README.md        # как запустить/использовать
├── BRIEF.md         # исходное задание
├── src/             # код
└── tests/           # тесты (если применимо)
```
