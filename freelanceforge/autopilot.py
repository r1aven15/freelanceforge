"""Автопилот: собрать заказы → оценить новые → написать предложения по лучшим.

Одна реализация для API, Telegram-бота и CLI.
"""

from __future__ import annotations

import json

from . import db, ingestion, proposals, scoring


def score_pending() -> list[tuple[int, int]]:
    """Оценить все заказы в статусе new. Вернуть [(балл, id)]."""
    scored: list[tuple[int, int]] = []
    for row in db.query("SELECT * FROM jobs WHERE status = 'new'"):
        job = db.row_to_dict(row)
        detail = scoring.score_job(job)
        db.execute(
            "UPDATE jobs SET score = ?, score_json = ?, status = 'scored' WHERE id = ?",
            (detail["score"], json.dumps(detail, ensure_ascii=False), job["id"]),
        )
        scored.append((detail["score"], job["id"]))
    return scored


def make_proposal_for(job: dict) -> dict:
    """Создать черновик предложения для заказа и сдвинуть статус."""
    prop = proposals.generate_proposal(job)
    db.execute(
        "INSERT INTO proposals (job_id, body, price, tone, status, created_at) VALUES (?,?,?,?,?,?)",
        (job["id"], prop["body"], prop["price"], prop["tone"], "draft", db.now()),
    )
    db.execute("UPDATE jobs SET status = 'proposal_sent' WHERE id = ?", (job["id"],))
    return prop


def run(top_n: int = 5, min_score: int = 45, do_ingest: bool = True) -> dict:
    """Полный цикл. Возвращает сводку."""
    ingest_stats = ingestion.ingest() if do_ingest else {"new_jobs": 0}
    scored = score_pending()
    scored.sort(reverse=True)
    made = 0
    for score, jid in scored[:top_n]:
        if score < min_score:
            continue
        row = db.query_one("SELECT * FROM jobs WHERE id = ?", (jid,))
        if not row:
            continue
        make_proposal_for(db.row_to_dict(row))
        made += 1
    res = {"ingest": ingest_stats, "new_jobs": ingest_stats.get("new_jobs", 0),
           "scored": len(scored), "proposals": made}
    db.log_event("autopilot", f"Автопилот: собрано {res['new_jobs']}, "
                 f"оценено {res['scored']}, предложений {made}")
    return res
