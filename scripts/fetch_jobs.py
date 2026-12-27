#!/usr/bin/env python3
"""Собирает реальные заказы из открытых лент и пишет site/jobs.json.

Работает в GitHub Actions (по расписанию), сервер не нужен. Только stdlib.
Ленты: Freelancer.com, We Work Remotely, RemoteOK, Remotive.
"""
import hashlib
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site" / "jobs.json"
UA = ("Mozilla/5.0 (compatible; FreelanceForgeBot/1.0; "
      "+https://github.com/r1aven15/freelanceforge)")

FEEDS = [
    {"name": "Freelancer.com", "url": "https://www.freelancer.com/rss.xml", "type": "rss"},
    {"name": "We Work Remotely", "url": "https://weworkremotely.com/remote-jobs.rss", "type": "rss"},
    {"name": "WWR Programming", "url": "https://weworkremotely.com/categories/remote-programming-jobs.rss", "type": "rss"},
    {"name": "RemoteOK", "url": "https://remoteok.com/api", "type": "remoteok"},
    {"name": "Remotive", "url": "https://remotive.com/api/remote-jobs", "type": "remotive"},
]


def get(url, timeout=25):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def strip_html(s):
    s = re.sub(r"<[^>]+>", " ", s or "")
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def extract_budget(text):
    if not text:
        return ""
    m = re.search(r"\(?\s*(?:Budget|Бюджет)\s*:?\s*([^),;\n]{1,40})", text, re.I)
    if m:
        return m.group(1).strip(" .;,")
    m = re.search(r"([$€£₽]\s?\d[\d\s.,]*|\d[\d\s.,]*\s?(?:USD|EUR|GBP|RUB|руб|\$|€|£|₽))", text, re.I)
    return m.group(1).strip() if m else ""


def parse_rss(raw, src):
    out = []
    try:
        root = ET.fromstring(raw)
    except Exception as e:  # noqa: BLE001
        print(f"[{src['name']}] xml error: {e}")
        return out
    for it in root.findall(".//item"):
        title = strip_html(it.findtext("title") or "")
        link = (it.findtext("link") or "").strip()
        desc = strip_html(it.findtext("description") or "")
        pub = (it.findtext("pubDate") or "").strip()
        if not title or not link:
            continue
        tags = []
        mj = re.search(r"Jobs:\s*([^)]+)", desc)
        if mj:
            tags = [t.strip() for t in mj.group(1).split(",") if t.strip()][:8]
        out.append({
            "title": title,
            "url": link,
            "description": desc[:600],
            "budget": extract_budget(desc) or extract_budget(title),
            "published": pub,
            "source": src["name"],
            "tags": tags,
        })
    return out


def parse_remoteok(raw, src):
    out = []
    for j in json.loads(raw):
        if not isinstance(j, dict) or "legal" in j:
            continue
        title = strip_html(j.get("position") or j.get("title") or "")
        url = j.get("url") or j.get("apply_url") or ""
        if not title or not url:
            continue
        sal = ""
        if j.get("salary_min") and j.get("salary_max"):
            sal = f"${j['salary_min']}-{j['salary_max']}"
        out.append({
            "title": title,
            "url": url,
            "description": strip_html(j.get("description", ""))[:600],
            "budget": sal,
            "published": j.get("date", ""),
            "source": src["name"],
            "tags": [str(t) for t in (j.get("tags") or [])][:8],
        })
    return out


def parse_remotive(raw, src):
    out = []
    for j in json.loads(raw).get("jobs", []):
        title = strip_html(j.get("title", ""))
        url = j.get("url", "")
        if not title or not url:
            continue
        out.append({
            "title": title,
            "url": url,
            "description": strip_html(j.get("description", ""))[:600],
            "budget": j.get("salary") or "",
            "published": j.get("publication_date", ""),
            "source": src["name"],
            "tags": [str(t) for t in (j.get("tags") or [])][:8],
        })
    return out


PARSERS = {"rss": parse_rss, "remoteok": parse_remoteok, "remotive": parse_remotive}


def main():
    items, seen, errors = [], set(), 0
    for src in FEEDS:
        try:
            raw = get(src["url"])
            parsed = PARSERS[src["type"]](raw, src)
            print(f"[{src['name']}] {len(parsed)} items")
            for it in parsed:
                key = it["url"].split("?")[0]
                if key in seen:
                    continue
                seen.add(key)
                it["id"] = hashlib.sha1(it["url"].encode()).hexdigest()[:12]
                items.append(it)
        except Exception as e:  # noqa: BLE001
            errors += 1
            print(f"[{src['name']}] ERROR {e}")

    if not items:
        print("Ничего не собрано — оставляю прежний jobs.json")
        return 0

    items = items[:150]
    payload = {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "count": len(items),
        "items": items,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(items)} items -> {OUT} (errors: {errors})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
