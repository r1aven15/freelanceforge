const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

const STATUS_LABEL = {
  new: "новый", scored: "оценён", shortlisted: "шортлист",
  proposal_sent: "предложение", won: "в работе", lost: "отказ", archived: "архив",
  active: "активен", in_progress: "в работе", delivered: "сдан", paid: "оплачен", closed: "закрыт",
  draft: "черновик", sent: "отправлено", accepted: "принято", rejected: "отклонено",
};

function esc(s) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).detail || msg; } catch (e) {}
    throw new Error(msg);
  }
  return res.json();
}

let toastTimer;
function toast(msg, ok = true) {
  const el = $("#toast");
  el.textContent = msg;
  el.style.borderColor = ok ? "var(--accent)" : "var(--danger)";
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function scoreClass(s) { return s >= 70 ? "score-hi" : s >= 45 ? "score-mid" : "score-lo"; }
function badge(status) {
  const cls = `badge badge-${status || "new"}`;
  return `<span class="${cls}">${STATUS_LABEL[status] || status || ""}</span>`;
}

/* ---------------- stats ---------------- */
async function loadStats() {
  const s = await api("/api/stats");
  const items = [
    [s.jobs.total, "заказов"],
    [s.proposals.total, "предложений"],
    [s.projects.total, "проектов"],
    [s.projects.completed, "завершено"],
  ];
  $("#stats").innerHTML = items
    .map(([v, l]) => `<div class="stat"><div class="stat-val">${v}</div><div class="stat-lbl">${l}</div></div>`)
    .join("");
}

async function loadHealth() {
  const h = await api("/api/health");
  const pill = $("#llm-pill");
  if (h.llm_online) {
    pill.className = "pill pill-ok";
    pill.textContent = `LLM: ${h.model}`;
  } else {
    pill.className = "pill pill-warn";
    pill.textContent = "LLM: офлайн (эвристики)";
  }
}

/* ---------------- jobs ---------------- */
async function loadJobs() {
  const jobs = await api("/api/jobs");
  const box = $("#jobs-list");
  if (!jobs.length) {
    box.innerHTML = `<div class="empty">Пока нет заказов. Нажмите «Собрать RSS» или «Демо».</div>`;
    return;
  }
  box.innerHTML = jobs.map(jobCard).join("");
}

function jobCard(j) {
  const d = j.score_detail || {};
  const matched = (d.matched || []).map((m) => `<span class="chip">${esc(m)}</span>`).join("");
  const flags = (d.red_flags || []).map((f) => `<span class="chip chip-flag">⚠ ${esc(f)}</span>`).join("");
  const cat = j.category ? `<span class="chip chip-cat">${esc(j.category)}</span>` : "";
  const scoreBlock = j.score > 0 || j.status !== "new"
    ? `<div class="score ${scoreClass(j.score)}">${Math.round(j.score)}<small>${esc(d.verdict || "рейтинг")}</small></div>`
    : `<div class="score score-lo" style="opacity:.5">–<small>нет</small></div>`;
  const link = j.url && !j.url.startsWith("demo://") && !j.url.startsWith("manual://")
    ? `<a class="btn btn-ghost btn-sm" href="${esc(j.url)}" target="_blank" rel="noopener">Открыть</a>` : "";

  return `
  <div class="card">
    <div class="card-head">
      <div>
        <div class="card-title">${esc(j.title)}</div>
        <div class="card-meta">
          <span>${badge(j.status)}</span>
          <span>${esc(j.source || "")}</span>
          ${j.budget ? `<span>💰 ${esc(j.budget)}</span>` : ""}
        </div>
      </div>
      ${scoreBlock}
    </div>
    ${j.description ? `<div class="card-desc">${esc(j.description.slice(0, 320))}${j.description.length > 320 ? "…" : ""}</div>` : ""}
    <div class="chips">${cat}${matched}${flags}</div>
    <div class="card-actions">
      <button class="btn btn-ghost btn-sm" onclick="scoreJob(${j.id})">Оценить</button>
      <button class="btn btn-ghost btn-sm" onclick="makeProposal(${j.id})">✍ Предложение</button>
      <button class="btn btn-accent btn-sm" onclick="acceptJob(${j.id})">В работу →</button>
      ${link}
    </div>
  </div>`;
}

async function scoreJob(id) {
  try { await api(`/api/jobs/${id}/score`, { method: "POST" }); toast("Оценка готова"); refresh(); }
  catch (e) { toast(e.message, false); }
}
async function makeProposal(id) {
  try {
    const p = await api(`/api/jobs/${id}/proposal`, { method: "POST", body: JSON.stringify({ tone: "professional" }) });
    openModal(`Предложение · ${p.price}`, `<div class="proposal-body">${esc(p.body)}</div>`,
      [{ label: "Копировать", fn: () => { navigator.clipboard?.writeText(p.body); toast("Скопировано"); } }]);
    refresh();
  } catch (e) { toast(e.message, false); }
}
async function acceptJob(id) {
  const client = prompt("Имя клиента (необязательно):") || "";
  try {
    const p = await api(`/api/jobs/${id}/accept`, { method: "POST", body: JSON.stringify({ client }) });
    toast(`Проект создан: ${p.price}`);
    refresh();
  } catch (e) { toast(e.message, false); }
}

/* ---------------- proposals ---------------- */
async function loadProposals() {
  const list = await api("/api/proposals");
  const box = $("#proposals-list");
  if (!list.length) { box.innerHTML = `<div class="empty">Предложений пока нет.</div>`; return; }
  box.innerHTML = list.map((p) => `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(p.job_title)}</div>
          <div class="card-meta"><span>${badge(p.status)}</span><span>💰 ${esc(p.price || "—")}</span><span>${esc(p.tone)}</span></div>
        </div>
      </div>
      <div class="proposal-body">${esc(p.body)}</div>
      <div class="card-actions">
        <button class="btn btn-ghost btn-sm" onclick="copyText(${p.id})">Копировать</button>
        <button class="btn btn-ghost btn-sm" onclick="sendProposal(${p.id})">Отметить отправленным</button>
      </div>
    </div>`).join("");
  window.__proposals = list;
}
function copyText(id) {
  const p = (window.__proposals || []).find((x) => x.id === id);
  if (p) { navigator.clipboard?.writeText(p.body); toast("Скопировано"); }
}
async function sendProposal(id) {
  try { await api(`/api/proposals/${id}/send`, { method: "POST" }); toast("Отправлено"); refresh(); }
  catch (e) { toast(e.message, false); }
}

/* ---------------- projects ---------------- */
async function loadProjects() {
  const list = await api("/api/projects");
  const box = $("#projects-list");
  if (!list.length) { box.innerHTML = `<div class="empty">Проектов пока нет. Возьмите заказ «В работу».</div>`; return; }
  box.innerHTML = list.map((p) => `
    <div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(p.title)}</div>
          <div class="card-meta"><span>${badge(p.status)}</span><span>${esc(p.client || "—")}</span><span>💰 ${esc(p.price || "—")}</span></div>
        </div>
      </div>
      <div class="card-actions">
        <button class="btn btn-accent btn-sm" onclick="deliverProject(${p.id})">Собрать бриф для агента</button>
        <button class="btn btn-ghost btn-sm" onclick="viewBrief(${p.id})">Показать бриф</button>
        ${p.deliverable_path ? `<span class="muted" style="align-self:center">📁 ${esc(p.deliverable_path.split("/").slice(-1)[0])}</span>` : ""}
      </div>
    </div>`).join("");
}
async function deliverProject(id) {
  try { const r = await api(`/api/projects/${id}/deliver`, { method: "POST" }); toast(`Бриф готов (${r.mode})`); refresh(); }
  catch (e) { toast(e.message, false); }
}
async function viewBrief(id) {
  try {
    const r = await api(`/api/projects/${id}/brief`);
    openModal("Бриф для ИИ-агента", `<pre>${esc(r.brief)}</pre>`,
      [{ label: "Копировать", fn: () => { navigator.clipboard?.writeText(r.brief); toast("Скопировано"); } }]);
  } catch (e) { toast(e.message, false); }
}

/* ---------------- skills ---------------- */
let SKILLS = [];
async function loadSkills() {
  SKILLS = await api("/api/skills");
  $("#skills-count").textContent = `${SKILLS.length} навыков`;
  renderSkills("");
}
function renderSkills(q) {
  q = q.toLowerCase();
  const list = SKILLS.filter((s) => (s.name + " " + s.category + " " + s.description).toLowerCase().includes(q));
  $("#skills-list").innerHTML = list.map((s) => `
    <div class="skill" onclick="viewSkill('${esc(s.name)}')">
      <div class="skill-name"><span>${esc(s.name)}</span><span class="skill-num">#${s.id}</span></div>
      <div class="skill-cat">${esc(s.category)} · ${esc(s.repo)}</div>
      <div class="skill-desc">${esc(s.description)}</div>
    </div>`).join("") || `<div class="empty">Ничего не найдено.</div>`;
}
async function viewSkill(name) {
  const r = await api(`/api/skills/${encodeURIComponent(name)}`);
  openModal(name, `<pre>${esc(r.content)}</pre>`,
    [{ label: "Копировать установку", fn: () => {
        const m = r.content.match(/```bash\n([\s\S]*?)```/);
        if (m) { navigator.clipboard?.writeText(m[1].trim()); toast("Команда скопирована"); }
      } }]);
}

/* ---------------- events ---------------- */
async function loadEvents() {
  const list = await api("/api/events");
  const box = $("#events-list");
  if (!list.length) { box.innerHTML = `<div class="empty">Журнал пуст.</div>`; return; }
  box.innerHTML = list.map((e) => `
    <div class="event">
      <div class="event-msg">${esc(e.message)}</div>
      <div class="event-meta">${esc(e.ts)} · ${esc(e.kind)}</div>
    </div>`).join("");
}

/* ---------------- chat ---------------- */
async function loadChat() {
  const [msgs, status] = await Promise.all([api("/api/chat"), api("/api/agent/status")]);
  renderChatStatus(status);
  const box = $("#chat-messages");
  box.innerHTML = msgs.map(chatBubble).join("") ||
    `<div class="empty">Пока пусто. Напишите первое сообщение агенту.</div>`;
  box.scrollTop = box.scrollHeight;
}
function chatBubble(m) {
  const cls = m.role === "user" ? "msg-user" : m.role === "agent" ? "msg-agent" : "msg-system";
  const t = (m.created_at || "").replace("T", " ").slice(0, 16);
  return `<div class="msg ${cls}">${esc(m.body)}<span class="msg-time">${esc(t)}</span></div>`;
}
function renderChatStatus(s) {
  const dot = (on) => `<span class="dot ${on ? "dot-on" : "dot-off"}"></span>`;
  $("#chat-status").innerHTML =
    `<span>${dot(s.openhands_configured)} OpenHands: ${s.openhands_configured ? esc(s.openhands_base_url) : "не подключён (офлайн)"}</span>` +
    `<span>${dot(s.telegram_configured)} Telegram: ${s.telegram_configured ? "вкл" : "выкл"}</span>` +
    `<span>${dot(s.llm_online)} LLM: ${s.llm_online ? "онлайн" : "эвристики"}</span>`;
}
async function sendChat(e) {
  e.preventDefault();
  const f = e.target;
  const body = f.body.value.trim();
  if (!body) return;
  f.body.value = "";
  try { await api("/api/chat", { method: "POST", body: JSON.stringify({ body }) }); await loadChat(); }
  catch (err) { toast(err.message, false); }
}
async function pollChat() {
  try { const r = await api("/api/chat/poll", { method: "POST" }); toast(`Новых ответов: ${r.added}`); await loadChat(); }
  catch (e) { toast(e.message, false); }
}

/* ---------------- modal ---------------- */
function openModal(title, bodyHtml, actions = []) {
  $("#modal-title").textContent = title;
  $("#modal-body").innerHTML = bodyHtml;
  const foot = $("#modal-foot");
  foot.innerHTML = "";
  actions.forEach((a) => {
    const b = document.createElement("button");
    b.className = "btn btn-accent btn-sm";
    b.textContent = a.label;
    b.onclick = a.fn;
    foot.appendChild(b);
  });
  const close = document.createElement("button");
  close.className = "btn btn-ghost btn-sm";
  close.textContent = "Закрыть";
  close.onclick = closeModal;
  foot.appendChild(close);
  $("#modal").classList.remove("hidden");
}
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal-close").onclick = closeModal;
$("#modal").onclick = (e) => { if (e.target.id === "modal") closeModal(); };

/* ---------------- actions ---------------- */
async function runAutopilot() {
  const b = $("#btn-autopilot");
  b.disabled = true; b.textContent = "⏳ Работаю…";
  try {
    const r = await api("/api/autopilot?top_n=5", { method: "POST" });
    toast(`Автопилот: +${r.ingest.new_jobs} заказов, ${r.scored} оценено, ${r.proposals} предложений`);
    refresh();
  } catch (e) { toast(e.message, false); }
  finally { b.disabled = false; b.textContent = "⚡ Автопилот"; }
}
async function runIngest() {
  const b = $("#btn-ingest"); b.disabled = true; b.textContent = "⏳…";
  try { const r = await api("/api/ingest", { method: "POST" }); toast(`Собрано новых: ${r.new_jobs} (лент ок: ${r.ok}/${r.feeds})`); refresh(); }
  catch (e) { toast(e.message, false); }
  finally { b.disabled = false; b.textContent = "Собрать RSS"; }
}
async function runSeed() {
  try { const r = await api("/api/seed", { method: "POST" }); toast(`Демо: добавлено ${r.added}`); refresh(); }
  catch (e) { toast(e.message, false); }
}
async function scoreAll() {
  try {
    const jobs = await api("/api/jobs?status=new");
    for (const j of jobs) await api(`/api/jobs/${j.id}/score`, { method: "POST" });
    toast(`Оценено: ${jobs.length}`); refresh();
  } catch (e) { toast(e.message, false); }
}

/* ---------------- tabs ---------------- */
$$(".tab").forEach((t) => t.onclick = () => {
  $$(".tab").forEach((x) => x.classList.remove("active"));
  t.classList.add("active");
  $$(".view").forEach((v) => v.classList.add("hidden"));
  $("#view-" + t.dataset.tab).classList.remove("hidden");
  if (t.dataset.tab === "chat") loadChat();
});

/* ---------------- forms ---------------- */
$("#add-job-form").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api("/api/jobs", { method: "POST", body: JSON.stringify({
      title: f.title.value, budget: f.budget.value, description: f.description.value,
    })});
    f.reset(); toast("Заказ добавлен"); refresh();
  } catch (err) { toast(err.message, false); }
};
$("#skill-search").oninput = (e) => renderSkills(e.target.value);
$("#btn-autopilot").onclick = runAutopilot;
$("#btn-ingest").onclick = runIngest;
$("#btn-seed").onclick = runSeed;
$("#btn-score-all").onclick = scoreAll;
$("#chat-form").onsubmit = sendChat;
$("#btn-poll").onclick = pollChat;

/* ---------------- PWA: установка на телефон ---------------- */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const b = $("#btn-install");
  if (b) b.hidden = false;
});
const installBtn = $("#btn-install");
if (installBtn) installBtn.onclick = async () => {
  if (!deferredPrompt) { toast("Меню браузера → «Установить приложение»"); return; }
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  installBtn.hidden = true;
};

/* ---------------- init ---------------- */
async function refresh() {
  try {
    await Promise.all([loadStats(), loadJobs(), loadProposals(), loadProjects(), loadEvents()]);
  } catch (e) { console.error(e); }
}
async function init() {
  await loadHealth();
  await loadSkills();
  await refresh();
}
init();
