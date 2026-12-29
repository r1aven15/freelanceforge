"""CLI: управление студией из терминала."""

from __future__ import annotations

import argparse
import json

from . import db, delivery, ingestion, proposals, scoring, seeds


def _print(obj) -> None:
    print(json.dumps(obj, ensure_ascii=False, indent=2))


def cmd_serve(args) -> None:
    import uvicorn
    from .config import settings

    uvicorn.run("freelanceforge.api:app", host=settings.host, port=args.port or settings.port, reload=False)


def cmd_ingest(args) -> None:
    _print(ingestion.ingest())


def cmd_seed(args) -> None:
    _print(seeds.seed_demo())


def cmd_score(args) -> None:
    db.init_db()
    rows = db.query("SELECT * FROM jobs WHERE status = 'new'")
    for row in rows:
        job = db.row_to_dict(row)
        d = scoring.score_job(job)
        db.execute(
            "UPDATE jobs SET score = ?, score_json = ?, status = 'scored' WHERE id = ?",
            (d["score"], json.dumps(d, ensure_ascii=False), job["id"]),
        )
        print(f"#{job['id']} {d['score']:>3}/100 [{d['verdict']}] {job['title'][:60]}")
    print(f"Оценено: {len(rows)}")


def cmd_propose(args) -> None:
    db.init_db()
    rows = db.query(
        "SELECT * FROM jobs WHERE status IN ('scored','new') AND score >= ? "
        "ORDER BY score DESC LIMIT ?",
        (args.min_score, args.limit),
    )
    for row in rows:
        job = db.row_to_dict(row)
        if not job.get("score_detail"):
            job["score_detail"] = scoring.score_job(job)
        p = proposals.generate_proposal(job)
        db.execute(
            "INSERT INTO proposals (job_id, body, price, tone, status, created_at) VALUES (?,?,?,?,?,?)",
            (job["id"], p["body"], p["price"], p["tone"], "draft", db.now()),
        )
        print(f"\n=== #{job['id']} {job['title'][:60]} — {p['price']} ({p['engine']}) ===\n{p['body']}")


def cmd_deliver(args) -> None:
    _print(delivery.deliver(args.project_id))


def cmd_skills(args) -> None:
    import json as _json
    from .config import ROOT

    cat = _json.loads((ROOT / "skills" / "catalog.json").read_text(encoding="utf-8"))
    for c in cat:
        print(f"{c['id']:>2}. {c['name']:<34} [{c['category']}]")


def cmd_autopilot(args) -> None:
    from . import autopilot
    _print(autopilot.run(top_n=args.top))


def cmd_telegram(args) -> None:
    from .telegram_bot import run
    run()


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="freelanceforge", description="AI-студия для фриланса")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("serve", help="запустить веб-панель")
    s.add_argument("--port", type=int, default=None)
    s.set_defaults(func=cmd_serve)

    s = sub.add_parser("ingest", help="собрать заказы из RSS")
    s.set_defaults(func=cmd_ingest)

    s = sub.add_parser("seed", help="добавить демо-заказы")
    s.set_defaults(func=cmd_seed)

    s = sub.add_parser("score", help="оценить новые заказы")
    s.set_defaults(func=cmd_score)

    s = sub.add_parser("propose", help="сгенерировать предложения")
    s.add_argument("--min-score", type=int, default=45)
    s.add_argument("--limit", type=int, default=10)
    s.set_defaults(func=cmd_propose)

    s = sub.add_parser("deliver", help="собрать бриф для проекта")
    s.add_argument("project_id", type=int)
    s.set_defaults(func=cmd_deliver)

    s = sub.add_parser("skills", help="список скиллов")
    s.set_defaults(func=cmd_skills)

    s = sub.add_parser("autopilot", help="полный цикл: ingest→score→propose")
    s.add_argument("--top", type=int, default=5)
    s.set_defaults(func=cmd_autopilot)

    s = sub.add_parser("telegram", help="запустить Telegram-бота (управление с телефона)")
    s.set_defaults(func=cmd_telegram)
    return p


def main() -> None:
    args = build_parser().parse_args()
    db.init_db()
    args.func(args)


if __name__ == "__main__":
    main()
