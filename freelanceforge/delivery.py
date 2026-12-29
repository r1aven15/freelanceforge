"""Передача задачи в исполнение: собираем задание для ИИ-исполнителя.

Исполнитель — внешний ИИ-агент (например, чат Freebuff): человек копирует
задание из приложения, агент делает работу. Режим offline: собираем
подробный markdown-бриф с полным текстом заказа, критериями готовности и
набором нужных скиллов и кладём в data/deliverables/<project-id>/.
"""

from __future__ import annotations

import json
import re

from .config import ROOT
from . import db

DELIVER_DIR = ROOT / "data" / "deliverables"

# Карта «тема заказа -> скиллы каталога», чтобы агент подхватил нужные навыки.
SKILL_MAP: dict[str, list[str]] = {
    "web": ["frontend-design", "web-design-guidelines", "vercel-react-best-practices", "shadcn"],
    "landing": ["frontend-design", "design-taste-frontend", "copywriting", "seo-audit"],
    "design": ["frontend-design", "design-taste-frontend", "ui-ux-pro-max", "brandkit", "theme-factory"],
    "python": ["tdd", "code-review", "systematic-debugging", "implement"],
    "automation": ["tdd", "codebase-design", "implement", "webapp-testing"],
    "scraping": ["agent-browser", "browser-use", "research"],
    "bot": ["tdd", "implement", "code-review"],
    "data": ["xlsx", "pdf", "research"],
    "excel": ["xlsx"],
    "documents": ["docx", "pdf", "pptx", "doc-coauthoring"],
    "presentation": ["pptx", "theme-factory"],
    "copywriting": ["copywriting", "seo-audit"],
    "seo": ["seo-audit", "copywriting"],
    "research": ["research", "brainstorming"],
    # русские синонимы
    "лендинг": ["frontend-design", "design-taste-frontend", "copywriting", "seo-audit"],
    "сайт": ["frontend-design", "web-design-guidelines", "shadcn"],
    "бот": ["tdd", "implement", "code-review"],
    "телеграм": ["tdd", "implement", "code-review"],
    "парсер": ["agent-browser", "browser-use", "research"],
    "парсинг": ["agent-browser", "browser-use", "research"],
    "автоматизац": ["tdd", "codebase-design", "implement", "webapp-testing"],
    "таблиц": ["xlsx"],
    "презентац": ["pptx", "theme-factory"],
    "документ": ["docx", "pdf", "doc-coauthoring"],
    "дизайн": ["frontend-design", "design-taste-frontend", "ui-ux-pro-max", "brandkit"],
    "текст": ["copywriting", "seo-audit"],
    "нейросет": ["implement", "tdd"],
}


def recommend_skills(job: dict) -> list[str]:
    text = f"{job.get('title','')} {job.get('description','')} {job.get('category','')}".lower()
    picked: list[str] = []
    for key, skills in SKILL_MAP.items():
        if key in text:
            for s in skills:
                if s not in picked:
                    picked.append(s)
    # базовый набор для любой разработки
    for s in ("to-spec", "writing-plans", "implement", "verification-before-completion", "code-review"):
        if s not in picked:
            picked.append(s)
    return picked


def _acceptance_criteria(job: dict) -> list[str]:
    return [
        "Результат соответствует описанию задачи и работает end-to-end.",
        "Есть короткая инструкция по запуску/использованию (README).",
        "Ключевая логика покрыта тестами или проверена вручную по шагам.",
        "Код читаемый, без секретов в репозитории, зависимости зафиксированы.",
        "Сдан превью/демо-доступ или архив с исходниками.",
    ]


def build_brief(project: dict, job: dict | None) -> str:
    job = job or {}
    skills = recommend_skills(job)
    criteria = _acceptance_criteria(job)
    title = project.get("title") or job.get("title", "Задача")
    desc = (job.get("description") or "Описание уточняется у заказчика.").strip()

    lines = [
        f"# Бриф проекта #{project.get('id')}: {title}",
        "",
        f"**Клиент:** {project.get('client') or '—'}",
        f"**Цена:** {project.get('price') or '—'}",
        f"**Источник заказа:** {job.get('url','—')}",
        f"**Бюджет заказчика:** {job.get('budget') or '—'}",
        "",
        "## Что нужно сделать (полный текст заказа)",
        desc,
        "",
        "## План работы (по этапам)",
        "1. **Уточнение.** Сформулируй цель, ограничения и 2–3 вопроса заказчику. "
        "Используй скилл `to-spec` / `grill-me`.",
        "2. **Планирование.** Разбей на задачи с критериями готовности (`writing-plans`, `to-tickets`).",
        "3. **Реализация.** Пиши через тесты и пошаговый план (`tdd`, `implement`).",
        "4. **Проверка.** Прогони тесты и сценарии (`verification-before-completion`, `webapp-testing`).",
        "5. **Ревью.** Проверь код на ошибки и риски (`code-review`).",
        "6. **Сдача.** Подготовь README и передай результат (`handoff`).",
        "",
        "## Рекомендуемые скиллы",
        ", ".join(f"`{s}`" for s in skills),
        "",
        "## Критерии готовности (Definition of Done)",
    ]
    lines += [f"- [ ] {c}" for c in criteria]
    lines += [
        "",
        "## Ограничения",
        "- Не добавляй в репозиторий секреты и ключи.",
        "- Не выходи за согласованный объём: изменения сверх ТЗ — отдельным предложением.",
        "- Отчитывайся промежуточным результатом до финальной сдачи.",
        "",
        "## Формат сдачи",
        "Рабочий проект + README + (для веба) ссылка на превью или архив.",
    ]
    return "\n".join(lines)


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9а-я]+", "-", (text or "").lower()).strip("-")[:40] or "project"


def deliver(project_id: int) -> dict:
    project = db.query_one("SELECT * FROM projects WHERE id = ?", (project_id,))
    if not project:
        return {"ok": False, "error": "project not found"}
    project = db.row_to_dict(project)
    job = None
    if project.get("job_id"):
        row = db.query_one("SELECT * FROM jobs WHERE id = ?", (project["job_id"],))
        job = db.row_to_dict(row) if row else None

    brief = build_brief(project, job)
    out_dir = DELIVER_DIR / f"{project_id:04d}-{_slug(project['title'])}"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "BRIEF.md").write_text(brief, encoding="utf-8")
    (out_dir / "project.json").write_text(
        json.dumps({"project": project, "job": job}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    (out_dir / "README.md").write_text(
        f"# {project['title']}\n\nЭтот каркас создан FreelanceForge.\n"
        "Откройте `BRIEF.md` — это задание для ИИ-агента.\n",
        encoding="utf-8",
    )
    db.execute(
        "UPDATE projects SET deliverable_path = ?, status = 'in_progress' WHERE id = ?",
        (str(out_dir), project_id),
    )
    db.log_event("deliver", f"Проект #{project_id}: бриф собран", {"path": str(out_dir)})
    return {"ok": True, "brief_path": str(out_dir / "BRIEF.md"), "mode": "offline", "brief": brief}
