---
name: supabase-postgres-best-practices
description: Проверяет Postgres в Supabase по практическим правилам. Помогает ускорить запросы, добавить индексы и закрыть опасные права доступа. Навык проверяет запросы, индексы и права доступа. Сначала применяйте советы на тестовой базе и сохраняйте резервную копию. Так база останется быстрой и не откроет поль
source: supabase/agent-skills
category: Базы данных
url: https://github.com/supabase/agent-skills
---

# supabase-postgres-best-practices

**Категория:** Базы данных
**Источник:** supabase/agent-skills — https://github.com/supabase/agent-skills

## Когда применять
Проверяет Postgres в Supabase по практическим правилам. Помогает ускорить запросы, добавить индексы и закрыть опасные права доступа. Навык проверяет запросы, индексы и права доступа. Сначала применяйте советы на тестовой базе и сохраняйте резервную копию. Так база останется быстрой и не откроет пользователям лишние данные.

## Установка
```bash
npx skills add https://github.com/supabase/agent-skills --skill supabase-postgres-best-practices
```

## В пайплайне FreelanceForge
Этот навык подключён к стадии: см. `prompts/` и `skills/README.md`, чтобы понять,
на каком шаге агент его вызывает (обнаружение → квалификация → предложение →
выполнение → проверка → сдача).
