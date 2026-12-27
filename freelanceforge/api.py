"""FastAPI-приложение и REST API FreelanceForge."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import db, delivery, ingestion, notify, proposals, scoring, seeds
from .agent_bridge import bridge
from .config import ROOT, settings
from .llm import llm

WEB_DIR = ROOT / "web"
SKILLS_DIR = ROOT / "skills"

@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init_db()
    if db.query_one("SELECT COUNT(*) AS c FROM jobs")["c"] == 0:
        seeds.seed_demo()
    yield


app = FastAPI(title="FreelanceForge", version="1.0.0", lifespan=lifespan)


# ---------------------------------------------------------------- models
class JobIn(BaseModel):
    title: str
    description: str = ""
    budget: str = ""
    url: str = ""


class ProposalIn(BaseModel):
    tone: str = "professional"


class AcceptIn(BaseModel):
    client: str = ""
    price: str = ""


class StatusIn(BaseModel):
    status: str


class ChatIn(BaseModel):
    body: str


class ReplyIn(BaseModel):
    body: str


# ---------------------------------------------------------------- helpers
def _jobs(where: str = "", params: tuple = (), limit: int = 200) -> list[dict]:
    sql = "SELECT * FROM jobs"
    if where:
        sql += f" WHERE {where}"
    sql += " ORDER BY score DESC, id DESC LIMIT ?"
    return [db.row_to_dict(r) for r in db.query(sql, params + (limit,))]


# ---------------------------------------------------------------- pages
@app.get("/")
def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


@app.get("/sw.js")
def service_worker() -> FileResponse:
    return FileResponse(WEB_DIR / "sw.js", media_type="application/javascript")


# ---------------------------------------------------------------- API
@app.get("/api/health")
def health() -> dict:
    return {"ok": True, "llm_online": llm.online, "model": settings.llm_model if llm.online else None}


@app.get("/api/profile")
def profile() -> dict:
    p = settings.profile
    return {
        "name": p.name,
        "tagline": p.tagline,
        "skills": p.skills,
        "min_budget": p.min_budget,
        "hourly_rate": p.hourly_rate,
        "currency": p.currency,
        "languages": p.languages,
        "llm_online": llm.online,
    }


@app.get("/api/stats")
def stats() -> dict:
    jobs = db.query("SELECT status, COUNT(*) c, AVG(score) s FROM jobs GROUP BY status")
    by_status = {r["status"]: r["c"] for r in jobs}
    total_jobs = sum(by_status.values())
    proposals_total = db.query_one("SELECT COUNT(*) c FROM proposals")["c"]
    projects = db.query("SELECT status, COUNT(*) c FROM projects GROUP BY status")
    proj_by_status = {r["status"]: r["c"] for r in projects}
    revenue = db.query_one("SELECT COUNT(*) c FROM projects WHERE status IN ('delivered','paid')")
    return {
        "jobs": {"total": total_jobs, "by_status": by_status},
        "proposals": {"total": proposals_total},
        "projects": {"total": sum(proj_by_status.values()), "by_status": proj_by_status,
                     "completed": revenue["c"] if revenue else 0},
        "llm_online": llm.online,
    }


@app.get("/api/jobs")
def list_jobs(status: str = "", limit: int = 200) -> list[dict]:
    if status:
        return _jobs("status = ?", (status,), limit)
    return _jobs(limit=limit)


@app.post("/api/jobs")
def create_job(payload: JobIn) -> dict:
    job = ingestion.add_manual(payload.title, payload.description, payload.budget, payload.url)
    if not job:
        raise HTTPException(status_code=409, detail="Такой заказ уже есть")
    return job


@app.post("/api/jobs/{job_id}/score")
def score_one(job_id: int) -> dict:
    row = db.query_one("SELECT * FROM jobs WHERE id = ?", (job_id,))
    if not row:
        raise HTTPException(404, "not found")
    job = db.row_to_dict(row)
    detail = scoring.score_job(job)
    db.execute(
        "UPDATE jobs SET score = ?, score_json = ?, status = 'scored' WHERE id = ?",
        (detail["score"], json.dumps(detail, ensure_ascii=False), job_id),
    )
    db.log_event("score", f"Заказ #{job_id} оценён: {detail['score']}/100", detail)
    return {"job_id": job_id, **detail}


@app.post("/api/jobs/{job_id}/proposal")
def make_proposal(job_id: int, payload: ProposalIn) -> dict:
    row = db.query_one("SELECT * FROM jobs WHERE id = ?", (job_id,))
    if not row:
        raise HTTPException(404, "not found")
    job = db.row_to_dict(row)
    if not job.get("score_detail"):
        job["score_detail"] = scoring.score_job(job)
    prop = proposals.generate_proposal(job, tone=payload.tone)
    pid = db.execute(
        "INSERT INTO proposals (job_id, body, price, tone, status, created_at) VALUES (?,?,?,?,?,?)",
        (job_id, prop["body"], prop["price"], prop["tone"], "draft", db.now()),
    )
    db.execute("UPDATE jobs SET status = 'proposal_sent' WHERE id = ?", (job_id,))
    db.log_event("proposal", f"Предложение для заказа #{job_id} готово", {"engine": prop["engine"]})
    notify.notify_proposal(job, prop["price"])
    return {"id": pid, "job_id": job_id, **prop}


@app.post("/api/jobs/{job_id}/status")
def set_job_status(job_id: int, payload: StatusIn) -> dict:
    db.execute("UPDATE jobs SET status = ? WHERE id = ?", (payload.status, job_id))
    return {"ok": True}


@app.get("/api/proposals")
def list_proposals(limit: int = 100) -> list[dict]:
    rows = db.query(
        "SELECT p.*, j.title AS job_title, j.url AS job_url FROM proposals p "
        "JOIN jobs j ON j.id = p.job_id ORDER BY p.id DESC LIMIT ?",
        (limit,),
    )
    return [dict(r) for r in rows]


@app.post("/api/proposals/{proposal_id}/send")
def send_proposal(proposal_id: int) -> dict:
    db.execute("UPDATE proposals SET status = 'sent' WHERE id = ?", (proposal_id,))
    db.log_event("proposal_sent", f"Предложение #{proposal_id} отмечено отправленным")
    return {"ok": True}


@app.post("/api/jobs/{job_id}/accept")
def accept_job(job_id: int, payload: AcceptIn) -> dict:
    row = db.query_one("SELECT * FROM jobs WHERE id = ?", (job_id,))
    if not row:
        raise HTTPException(404, "not found")
    job = db.row_to_dict(row)
    price = payload.price or (job.get("score_detail") or {}).get("price") or ""
    if not price:
        price = scoring.estimate_price(job, job.get("score_detail"))
    pid = db.execute(
        "INSERT INTO projects (job_id, title, client, price, status, created_at) VALUES (?,?,?,?,?,?)",
        (job_id, job["title"], payload.client, price, "active", db.now()),
    )
    db.execute("UPDATE jobs SET status = 'won' WHERE id = ?", (job_id,))
    db.execute("UPDATE proposals SET status = 'accepted' WHERE job_id = ?", (job_id,))
    db.log_event("accept", f"Заказ #{job_id} принят в работу", {"price": price})
    return {"id": pid, "title": job["title"], "client": payload.client, "price": price}


@app.get("/api/projects")
def list_projects(limit: int = 100) -> list[dict]:
    rows = db.query("SELECT * FROM projects ORDER BY id DESC LIMIT ?", (limit,))
    return [dict(r) for r in rows]


@app.post("/api/projects/{project_id}/deliver")
def deliver_project(project_id: int) -> dict:
    res = delivery.deliver(project_id)
    if not res.get("ok"):
        raise HTTPException(404, res.get("error", "not found"))
    return res


@app.get("/api/projects/{project_id}/brief")
def project_brief(project_id: int) -> JSONResponse:
    row = db.query_one("SELECT * FROM projects WHERE id = ?", (project_id,))
    if not row:
        raise HTTPException(404, "not found")
    project = db.row_to_dict(row)
    job = None
    if project.get("job_id"):
        jr = db.query_one("SELECT * FROM jobs WHERE id = ?", (project["job_id"],))
        job = db.row_to_dict(jr) if jr else None
    return JSONResponse({"brief": delivery.build_brief(project, job),
                         "skills": delivery.recommend_skills(job or {})})


@app.post("/api/ingest")
def run_ingest() -> dict:
    return ingestion.ingest()


@app.post("/api/seed")
def run_seed() -> dict:
    return seeds.seed_demo()


@app.post("/api/autopilot")
def autopilot(top_n: int = 5) -> dict:
    """Один клик: собрать заказы → оценить новые → предложения по лучшим."""
    ingest_stats = ingestion.ingest()
    new_jobs = [db.row_to_dict(r) for r in db.query("SELECT * FROM jobs WHERE status = 'new'")]
    scored = []
    for job in new_jobs:
        detail = scoring.score_job(job)
        db.execute(
            "UPDATE jobs SET score = ?, score_json = ?, status = 'scored' WHERE id = ?",
            (detail["score"], json.dumps(detail, ensure_ascii=False), job["id"]),
        )
        scored.append((detail["score"], job["id"]))
    scored.sort(reverse=True)
    proposals_made = 0
    for score, jid in scored[:top_n]:
        if score < 45:
            continue
        row = db.query_one("SELECT * FROM jobs WHERE id = ?", (jid,))
        job = db.row_to_dict(row)
        prop = proposals.generate_proposal(job)
        db.execute(
            "INSERT INTO proposals (job_id, body, price, tone, status, created_at) VALUES (?,?,?,?,?,?)",
            (jid, prop["body"], prop["price"], prop["tone"], "draft", db.now()),
        )
        db.execute("UPDATE jobs SET status = 'proposal_sent' WHERE id = ?", (jid,))
        proposals_made += 1
    db.log_event("autopilot", f"Автопилот: собрано {ingest_stats['new_jobs']}, "
                 f"оценено {len(scored)}, предложений {proposals_made}")
    notify.send(
        "⚡ <b>Автопилот завершён</b>\n"
        f"Собрано заказов: {ingest_stats['new_jobs']}\n"
        f"Оценено: {len(scored)}\n"
        f"Предложений: {proposals_made}"
    )
    return {"ingest": ingest_stats, "scored": len(scored), "proposals": proposals_made}


@app.get("/api/events")
def list_events(limit: int = 60) -> list[dict]:
    rows = db.query("SELECT * FROM events ORDER BY id DESC LIMIT ?", (limit,))
    out = []
    for r in rows:
        d = dict(r)
        if d.get("meta"):
            try:
                d["meta"] = json.loads(d["meta"])
            except json.JSONDecodeError:
                pass
        out.append(d)
    return out


@app.get("/api/skills")
def list_skills() -> list[dict]:
    return json.loads((SKILLS_DIR / "catalog.json").read_text(encoding="utf-8"))


@app.get("/api/skills/{name}")
def get_skill(name: str) -> dict:
    for p in SKILLS_DIR.glob("*/SKILL.md"):
        text = p.read_text(encoding="utf-8")
        if f"name: {name}\n" in text:
            return {"name": name, "content": text}
    raise HTTPException(404, "skill not found")


# ---------------------------------------------------------------- chat bridge
def _chat(limit: int = 100) -> list[dict]:
    rows = db.query(
        "SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT ?) ORDER BY id ASC",
        (limit,),
    )
    return [dict(r) for r in rows]


@app.get("/api/chat")
def chat_list(limit: int = 100) -> list[dict]:
    return _chat(limit)


@app.post("/api/chat")
def chat_send(payload: ChatIn) -> dict:
    body = payload.body.strip()
    if not body:
        raise HTTPException(400, "empty message")
    mid = db.execute(
        "INSERT INTO messages (role, body, created_at, read) VALUES ('user', ?, ?, 0)",
        (body, db.now()),
    )
    status = bridge.dispatch(body)
    if not bridge.configured:
        answer = _llm_chat_reply()
        if answer:
            db.execute(
                "INSERT INTO messages (role, body, created_at, read) VALUES ('agent', ?, ?, 1)",
                (answer, db.now()),
            )
        else:
            db.execute(
                "INSERT INTO messages (role, body, created_at, read) VALUES ('system', ?, ?, 1)",
                ("Агент офлайн. Задайте LLM_BASE_URL (бесплатный Groq/OpenRouter) или "
                 "OPENHANDS_BASE_URL=http://IP:порт — и агент начнёт отвечать. Пока любой "
                 "агент может читать /api/agent/inbox и отвечать через /api/agent/reply.",
                 db.now()),
            )
    return {"id": mid, "bridge": status}


def _llm_chat_reply() -> str | None:
    """Ответ ассистента с учётом истории (память между сессиями)."""
    if not llm.online:
        return None
    history = _chat(12)
    msgs = [{"role": "system", "content": (
        "Ты исполнитель AI-фриланс-студии FreelanceForge. Помни контекст диалога, "
        "отвечай кратко и по делу, на языке пользователя. Предлагай план из 3 шагов "
        "и при необходимости один уточняющий вопрос.")}]
    for m in history:
        if m["role"] == "user":
            msgs.append({"role": "user", "content": m["body"]})
        elif m["role"] == "agent":
            msgs.append({"role": "assistant", "content": m["body"]})
    return llm.chat(msgs, max_tokens=600)


@app.post("/api/chat/poll")
def chat_poll() -> dict:
    texts = bridge.poll()
    added = 0
    for t in texts:
        db.execute(
            "INSERT INTO messages (role, body, created_at, read) VALUES ('agent', ?, ?, 1)",
            (t, db.now()),
        )
        added += 1
    return {"added": added}


@app.get("/api/agent/inbox")
def agent_inbox(since_id: int = 0, peek: bool = False) -> list[dict]:
    """Новые сообщения пользователя для агента. По умолчанию помечает прочитанными."""
    rows = db.query(
        "SELECT * FROM messages WHERE role = 'user' AND id > ? ORDER BY id ASC",
        (since_id,),
    )
    out = [dict(r) for r in rows]
    if not peek and out:
        db.execute(
            f"UPDATE messages SET read = 1 WHERE role = 'user' AND id > ?", (since_id,)
        )
    return out


@app.post("/api/agent/reply")
def agent_reply(payload: ReplyIn) -> dict:
    """Ответ агента в чат. Так OpenHands/внешний бот пишет сюда."""
    body = payload.body.strip()
    if not body:
        raise HTTPException(400, "empty message")
    mid = db.execute(
        "INSERT INTO messages (role, body, created_at, read) VALUES ('agent', ?, ?, 1)",
        (body, db.now()),
    )
    db.log_event("agent_reply", "Агент ответил в чат", {"len": len(body)})
    return {"id": mid}


@app.get("/api/agent/status")
def agent_status() -> dict:
    return {
        "openhands_configured": bridge.configured,
        "openhands_base_url": settings.openhands_base_url or None,
        "conversation_id": bridge.conversation_id(),
        "telegram_configured": notify.configured(),
        "llm_online": llm.online,
    }


@app.post("/api/notify/test")
def notify_test() -> dict:
    ok = notify.send("✅ FreelanceForge: уведомления подключены.")
    return {"ok": ok, "telegram_configured": notify.configured()}


# статика для дашборда
app.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")
