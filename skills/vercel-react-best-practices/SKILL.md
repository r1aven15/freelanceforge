---
name: vercel-react-best-practices
description: Проверяет React и Next. js по рекомендациям Vercel. Находит медленные компоненты и помогает ускорить загрузку сайта. Навык ищет тяжелые компоненты, лишние запросы и другие причины медленной загрузки. Подходит для аудита перед релизом. Рекомендации помогают сократить лишние загрузки и ускорить отклик
source: vercel-labs/agent-skills
category: Разработка
url: https://github.com/vercel-labs/agent-skills
---

# vercel-react-best-practices

**Категория:** Разработка
**Источник:** vercel-labs/agent-skills — https://github.com/vercel-labs/agent-skills

## Когда применять
Проверяет React и Next. js по рекомендациям Vercel. Находит медленные компоненты и помогает ускорить загрузку сайта. Навык ищет тяжелые компоненты, лишние запросы и другие причины медленной загрузки. Подходит для аудита перед релизом. Рекомендации помогают сократить лишние загрузки и ускорить отклик интерфейса.

## Установка
```bash
npx skills add https://github.com/vercel-labs/agent-skills --skill vercel-react-best-practices
```

## В пайплайне FreelanceForge
Этот навык подключён к стадии: см. `prompts/` и `skills/README.md`, чтобы понять,
на каком шаге агент его вызывает (обнаружение → квалификация → предложение →
выполнение → проверка → сдача).
