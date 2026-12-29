#!/usr/bin/env python3
"""Собирает разовые заказы из открытых RSS-лент и пишет site/jobs.json.

Работает в GitHub Actions (по расписанию), сервер не нужен.
Только stdlib. Ленты: Freelancehunt, Freelance.ua, Freelancer.com.
Правила (стоп-темы, свежесть) — в freelanceforge/rules.py.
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
sys.path.insert(0, str(ROOT))

from freelanceforge import rules  # noqa: E402

OUT = ROOT / "site" / "jobs.json"
UA = ("Mozilla/5.0 (compatible; FreelanceForgeBot/1.0; "
      "+https://github.com/r1aven15/freelanceforge)")

MAX_AGE_DAYS = 4.0

# Только площадки с разовыми заказами. Постоянные вакансии (WWR, HN, RemoteOK
# и т.п.) убраны — это не заказы.
# region: "ru" — русские площадки (оплата в рублях/гривнах, проще вывести);
#         "foreign" — зарубежные (английский, комиссия и Payoneer/PayPal).
FEEDS = [
    {"name": "Freelancehunt", "url": "https://freelancehunt.com/projects.rss", "limit": 50, "region": "ru"},
    {"name": "Freelance.ua", "url": "https://freelance.ua/orders/rss", "limit": 30, "region": "ru"},
    {"name": "Freelancer.com", "url": "https://www.freelancer.com/rss.xml", "limit": 20, "region": "foreign"},
    {"name": "Freelancer Design", "url": "https://www.freelancer.com/rss/job_Website-Design.xml", "limit": 15, "region": "foreign"},
]

MAX_DESC = 4000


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
    m = re.search(
        r"([$€£₽₹₴]\s?\d[\d\s.,]*|\d[\d\s.,]*\s?(?:USD|EUR|GBP|RUB|UAH|KZT|BYN|INR|PLN|CZK|CAD|AUD|руб|грн|₸|₴|zł|zl|\$|€|£|₽|₹))",
        text, re.I)
    return m.group(1).strip() if m else ""


def detect_lang(text):
    t = text or ""
    cyr = len(re.findall(r"[а-яёіїєґ]", t, re.I))
    lat = len(re.findall(r"[a-z]", t, re.I))
    if cyr == 0 and lat == 0:
        return "other"
    return "ru" if cyr >= (cyr + lat) * 0.25 else "en"


def sanitize_xml(raw):
    """Терпим к «сырым» & и управляющим символам."""
    s = raw.decode("utf-8", "ignore") if isinstance(raw, bytes) else raw
    s = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", s)
    s = re.sub(r"&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)", "&amp;", s)
    return s.encode("utf-8")


def parse_rss(raw, src):
    out = []
    try:
        root = ET.fromstring(sanitize_xml(raw))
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
        cats = [strip_html(c.text or "") for c in it.findall("category")]
        tags = [t for t in cats if t][:8]
        out.append({
            "title": title,
            "url": link,
            "description": desc[:MAX_DESC],
            "budget": extract_budget(f"{title} {desc}"),
            "published": pub,
            "source": src["name"],
            "tags": tags,
        })
    return out


def main():
    items, seen, errors, ok_feeds = [], set(), 0, 0
    skipped_stop = skipped_old = 0
    now = datetime.now(timezone.utc)
    for src in FEEDS:
        try:
            raw = get(src["url"])
            parsed = parse_rss(raw, src)[: src.get("limit", 100)]
            ok_feeds += 1
            kept = 0
            for it in parsed:
                text = f"{it.get('title', '')} {it.get('description', '')}"
                age = rules.age_days(it.get("published"), now)
                if age is not None and age > MAX_AGE_DAYS:
                    skipped_old += 1
                    continue
                if rules.stop_hits(text):
                    skipped_stop += 1
                    continue
                key = it["url"].split("?")[0].rstrip("/")
                if key in seen:
                    continue
                seen.add(key)
                it["id"] = hashlib.sha1(it["url"].encode()).hexdigest()[:12]
                it["lang"] = detect_lang(text)
                it["cats"] = rules.detect_cats(text)
                it["region"] = src.get("region", "ru")
                items.append(it)
                kept += 1
            print(f"[{src['name']}] {len(parsed)} parsed, {kept} kept")
        except Exception as e:  # noqa: BLE001
            errors += 1
            print(f"[{src['name']}] ERROR {e}")

    if ok_feeds == 0:
        print("Ни один источник не ответил — оставляю прежний jobs.json")
        return 0

    # Русские площадки идут первыми: с ними проще работать и выводить деньги.
    items.sort(key=lambda x: (0 if x.get("region") == "ru" else 1, 0 if x["lang"] == "ru" else 1))
    items = items[:240]
    payload = {
        "updated": now.isoformat(timespec="seconds"),
        "count": len(items),
        "items": items,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Wrote {len(items)} items -> {OUT} "
          f"(stop: {skipped_stop}, old: {skipped_old}, errors: {errors})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
