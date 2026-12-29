"""Сбор заказов: RSS-ленты фриланс-площадок + ручное добавление.

Только разовые заказы (gigs): Freelancehunt, Freelance.ua, Freelancer.com.
Свежие (до 4 дней) и без стоп-тем. Если лента недоступна — пропускаем её.
"""

from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET
from urllib.parse import urlparse

import httpx

from . import db, rules

# Публичные RSS-ленты с разовыми заказами.
FEEDS: list[dict] = [
    {"name": "Freelancehunt", "url": "https://freelancehunt.com/projects.rss", "category": "ru"},
    {"name": "Freelance.ua", "url": "https://freelance.ua/orders/rss", "category": "ru"},
    {"name": "Freelancer.com", "url": "https://www.freelancer.com/rss.xml", "category": "en"},
]

MAX_AGE_DAYS = 4.0
_UA = {"User-Agent": "Mozilla/5.0 (compatible; FreelanceForgeBot/1.0; "
                     "+https://github.com/r1aven15/freelanceforge)"}


def _strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def _extract_budget(text: str) -> str:
    m = re.search(
        r"([$€£₽₹₴]\s?\d[\d\s.,]*|\d[\d\s.,]*\s?(?:USD|EUR|GBP|RUB|UAH|KZT|BYN|PLN|CZK|CAD|AUD|руб|грн|₸|₴|zł|zl))",
        text, re.I)
    return m.group(0).strip() if m else ""


def _parse_feed(content: bytes) -> list[dict]:
    entries: list[dict] = []
    try:
        import feedparser  # type: ignore

        parsed = feedparser.parse(content)
        for e in parsed.entries:
            entries.append({
                "title": e.get("title", ""),
                "link": e.get("link", ""),
                "summary": e.get("summary", "") or e.get("description", ""),
                "published": e.get("published", "") or e.get("updated", ""),
                "id": e.get("id", ""),
            })
        if entries:
            return entries
    except Exception:  # noqa: BLE001
        pass

    # Резервный парсер на stdlib (RSS 2.0 и Atom).
    try:
        root = ET.fromstring(content)
    except ET.ParseError:
        return entries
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
        entries.append({
            "title": _find("title"),
            "link": link,
            "summary": _find("description") or _find("summary") or _find("content"),
            "published": _find("pubDate") or _find("published") or _find("updated"),
            "id": _find("guid") or _find("id") or link,
        })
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
        "description": desc[:4000],
        "budget": _extract_budget(f"{title} {desc}"),
        "category": category,
        "posted_at": (entry.get("published") or "")[:40],
        "raw": str(entry)[:4000],
    }


def insert_job(job: dict) -> bool:
    """True, если заказ новый."""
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
    stats = {"feeds": 0, "ok": 0, "failed": 0, "skipped_stop": 0, "skipped_old": 0,
             "new_jobs": 0, "errors": []}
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
                    if not job:
                        continue
                    text = f"{job['title']} {job['description']}"
                    age = rules.age_days(job["posted_at"])
                    if age is not None and age > MAX_AGE_DAYS:
                        stats["skipped_old"] += 1
                        continue
                    if rules.stop_hits(text):
                        stats["skipped_stop"] += 1
                        continue
                    if insert_job(job):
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
    title = title.strip()
    url = url.strip() or f"manual://{hashlib.sha1(title.encode('utf-8')).hexdigest()[:16]}"
    job = {
        "source": source, "external_id": url, "url": url, "title": title,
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
