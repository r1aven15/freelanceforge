"""Сбор заказов: RSS-ленты фриланс-площадок + ручное добавление.

RSS — бесплатный и легальный способ получать свежие заказы без API-ключей и
без нарушения правил площадок. Если лента недоступна — просто пропускаем её.
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from urllib.parse import urlparse

import httpx

from . import db

# Публичные RSS-ленты. Список можно менять в настройках/через .env.
FEEDS: list[dict] = [
    {"name": "Freelancer.com", "url": "https://www.freelancer.com/rss.xml", "category": "all"},
    {"name": "Freelancehunt", "url": "https://freelancehunt.com/rss", "category": "all"},
    {"name": "FL.ru", "url": "https://www.fl.ru/rss/all.xml", "category": "ru"},
    {"name": "Habr Career", "url": "https://career.habr.com/vacancies/rss?type=all", "category": "ru"},
    {"name": "WeWorkRemotely", "url": "https://weworkremotely.com/categories/remote-programming-jobs.rss", "category": "dev"},
    {"name": "RemoteOK", "url": "https://remoteok.com/remote-jobs.rss", "category": "dev"},
]

_UA = {"User-Agent": "FreelanceForge/1.0 (+self-hosted freelance automation)"}


def _strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _extract_budget(text: str) -> str:
    m = re.search(r"(?:budget|бюджет|price|цена)[^.\n]{0,40}?([\$€₽]?\s?\d[\d,.\s]*\s?(?:USD|EUR|RUB|₽|\$|€|k)?)", text, re.I)
    if m:
        return m.group(0)[:60].strip()
    m2 = re.search(r"([\$€₽]\s?\d[\d,.\s]*|\d[\d,.\s]*\s?(?:USD|EUR|RUB|₽))", text)
    return m2.group(0).strip() if m2 else ""


def _parse_feed(content: bytes) -> list[dict]:
    entries: list[dict] = []
    try:
        import feedparser  # type: ignore

        parsed = feedparser.parse(content)
        for e in parsed.entries:
            entries.append(
                {
                    "title": e.get("title", ""),
                    "link": e.get("link", ""),
                    "summary": e.get("summary", "") or e.get("description", ""),
                    "published": e.get("published", "") or e.get("updated", ""),
                    "id": e.get("id", ""),
                }
            )
        if entries:
            return entries
    except Exception:  # noqa: BLE001
        pass

    # Резервный парсер на stdlib (RSS 2.0 и Atom).
    try:
        root = ET.fromstring(content)
    except ET.ParseError:
        return entries
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    for item in root.iter():
        tag = item.tag.split("}")[-1]
        if tag not in ("item", "entry"):
            continue
        def _find(name: str) -> str:
            for child in item:
                if child.tag.split("}")[-1] == name:
                    return (child.text or "").strip()
            return ""
        link = _find("link")
        if not link:
            for child in item:
                if child.tag.split("}")[-1] == "link":
                    link = child.attrib.get("href", "")
        entries.append(
            {
                "title": _find("title"),
                "link": link,
                "summary": _find("description") or _find("summary") or _find("content"),
                "published": _find("pubDate") or _find("published") or _find("updated"),
                "id": _find("guid") or _find("id") or link,
            }
        )
    return entries


def _normalize(entry: dict, source: str, category: str) -> dict | None:
    url = (entry.get("link") or "").strip()
    title = _strip_html(entry.get("title", ""))
    if not url or not title:
        return None
    desc = _strip_html(entry.get("summary", ""))
    return {
        "source": source,
        "external_id": (entry.get("id") or url)[:200],
        "url": url,
        "title": title[:300],
        "description": desc[:5000],
        "budget": _extract_budget(desc),
        "category": category,
        "posted_at": (entry.get("published") or "")[:40],
        "raw": str(entry)[:4000],
    }


def insert_job(job: dict) -> bool:
    """True, если вакансия новая."""
    if not job.get("url"):
        return False
    try:
        db.execute(
            "INSERT INTO jobs (source, external_id, url, title, description, budget, "
            "category, posted_at, raw, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
            (
                job.get("source"), job.get("external_id"), job["url"], job["title"],
                job.get("description"), job.get("budget"), job.get("category"),
                job.get("posted_at"), job.get("raw"), db.now(),
            ),
        )
        return True
    except Exception:  # noqa: BLE001 - UNIQUE(url) -> дубликат
        return False


def ingest(feeds: list[dict] | None = None) -> dict:
    feeds = feeds if feeds is not None else FEEDS
    stats = {"feeds": 0, "ok": 0, "failed": 0, "new_jobs": 0, "errors": []}
    with httpx.Client(timeout=25, headers=_UA, follow_redirects=True) as client:
        for feed in feeds:
            stats["feeds"] += 1
            try:
                r = client.get(feed["url"])
                r.raise_for_status()
                entries = _parse_feed(r.content)
                new = 0
                for e in entries:
                    job = _normalize(e, feed["name"], feed.get("category", "all"))
                    if job and insert_job(job):
                        new += 1
                stats["ok"] += 1
                stats["new_jobs"] += new
                db.log_event("ingest", f"{feed['name']}: +{new} новых", {"url": feed["url"]})
            except Exception as exc:  # noqa: BLE001
                stats["failed"] += 1
                stats["errors"].append(f"{feed['name']}: {type(exc).__name__}")
                db.log_event("ingest_error", f"{feed['name']}: {exc}"[:300])
    db.log_event("ingest_done", f"Собрано новых: {stats['new_jobs']}", stats)
    return stats


def add_manual(title: str, description: str = "", budget: str = "", url: str = "",
               source: str = "manual") -> dict | None:
    url = url.strip() or f"manual://{db.now()}/{abs(hash(title)) % 10**8}"
    job = {
        "source": source, "external_id": url, "url": url, "title": title.strip(),
        "description": description.strip(), "budget": budget.strip(),
        "category": "manual", "posted_at": db.now(), "raw": "",
    }
    if insert_job(job):
        db.log_event("manual_job", f"Добавлен заказ: {title[:80]}")
        return db.row_to_dict(db.query_one("SELECT * FROM jobs WHERE url = ?", (url,)))
    return None


def domain_of(url: str) -> str:
    try:
        return urlparse(url).netloc
    except Exception:  # noqa: BLE001
        return ""
