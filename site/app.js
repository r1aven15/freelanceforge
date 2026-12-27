/* FreelanceForge — рабочее место фрилансера (без ключей и сервера).
   «Мозг» — внешний чат с агентом: приложение готовит задание, принимает ответ
   и отправляет клиенту. Всё остальное считается локально. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nowISO = () => new Date().toISOString();

const LS_STATE = "ff_work_v1";
let state = { jobs: [], proposals: [] };

function load() {
  try { state = JSON.parse(localStorage.getItem(LS_STATE)) || state; } catch (e) { /* ignore */ }
  state.jobs = state.jobs || [];
  state.proposals = state.proposals || [];
  state.jobs.forEach((j) => {
    j.scoreDetail = scoreJob(j);
    j.score = j.scoreDetail.score;
    j.verdict = j.scoreDetail.verdict;
  });
}
function save() { localStorage.setItem(LS_STATE, JSON.stringify(state)); }

/* ---------------- оценка и анализ (локально) ---------------- */
const KW = {
  python: 8, fastapi: 9, django: 6, flask: 5, javascript: 6, typescript: 6, react: 7,
  vue: 6, node: 6, html: 4, css: 4, "верстк": 5, landing: 6, "лендинг": 6, "сайт": 4, web: 4,
  telegram: 8, "телеграм": 8, "бот": 6, bot: 6, automation: 8, "автоматизац": 8,
  scraping: 8, "парсинг": 8, parser: 6, excel: 6, "таблиц": 4, "sheets": 5,
  data: 5, "аналитик": 6, ai: 6, "ии": 5, gpt: 5, chatgpt: 5, llm: 6,
  api: 5, "интеграц": 5, design: 5, "дизайн": 5, figma: 5, ui: 4, ux: 4,
  seo: 5, copywriting: 5, "копирайт": 5, "текст": 4, presentation: 4, "презентац": 4,
  pdf: 3, docx: 3, word: 3, script: 4, "скрипт": 4,
};
const FLAGS = ["бесплатн", "тестовое", "портфолио", "доля в проект", "equity",
  "за отзыв", "без оплаты", "free test", "unpaid", "no budget", "бюджет обсуждается"];

const BOUND = "[^a-zа-яё0-9]";
function kwHit(text, k) {
  if (k.length <= 3) {
    return new RegExp(`(^|${BOUND})${k}(${BOUND}|$)`, "i").test(text);
  }
  return text.includes(k);
}
function anyHit(text, words) { return words.some((w) => kwHit(text, w)); }

function parseBudget(s) {
  if (!s) return null;
  const m = String(s).match(/(\d[\d\s.,]*)/);
  if (!m) return null;
  const v = parseFloat(m[1].replace(/[\s,]/g, ""));
  return isNaN(v) ? null : v;
}

function scoreJob(job) {
  const text = `${job.title || ""} ${job.description || ""} ${job.budget || ""}`.toLowerCase();
  let pts = 50;
  const hits = [];
  for (const [k, w] of Object.entries(KW)) if (kwHit(text, k)) { pts += w; hits.push(k); }
  pts = Math.min(pts, 95);
  const num = parseBudget(job.budget);
  if (num == null) pts -= 3;
  else if (num >= 1000) pts += 8;
  else if (num >= 300) pts += 5;
  else if (num >= 100) pts += 2;
  else pts -= 5;
  const flags = FLAGS.filter((f) => text.includes(f));
  pts -= flags.length * 18;
  pts = Math.max(5, Math.min(99, Math.round(pts)));
  const verdict = pts >= 70 ? "hot" : pts >= 45 ? "ok" : "low";
  return { score: pts, verdict, hits: [...new Set(hits)].slice(0, 8), flags };
}

function estimate(job) {
  const t = `${job.title || ""} ${job.description || ""}`.toLowerCase();
  const num = parseBudget(job.budget);
  const isWeb = anyHit(t, ["лендинг", "landing", "сайт", "web", "website", "веб"]);
  const isBot = anyHit(t, ["бот", "telegram", "телеграм", "bot", "whatsapp"]);
  const isParse = anyHit(t, ["парсинг", "scraping", "автоматизац"]);
  const isAI = anyHit(t, ["ai", "gpt", "ии", "llm", "chatgpt"]);
  const isDesign = anyHit(t, ["дизайн", "design", "figma"]);
  const isPres = anyHit(t, ["презентац", "presentation"]);

  let price;
  if (num) price = job.budget;
  else {
    let base = 80;
    if (isWeb) base = 300;
    if (isBot) base = 200;
    if (isParse) base = 150;
    if (isAI) base = 400;
    if (isDesign) base = 120;
    if (isPres) base = 80;
    price = `${base}–${base * 2} USD`;
  }
  let days = 5;
  if (anyHit(t, ["срочно", "asap"])) days = 2;
  if (isAI || anyHit(t, ["интеграц"])) days = Math.max(days, 10);
  if (isWeb) days = Math.max(days, 7);
  const timeline = `${Math.max(2, days - 2)}–${days + 3} дней`;

  const risks = [...new Set(FLAGS.filter((f) => t.includes(f)))];
  if (!num) risks.push("бюджет не указан");
  if (anyHit(t, ["срочно", "asap"])) risks.push("сжатые сроки");
  if (anyHit(t, ["дёшево", "дешево", "cheap"])) risks.push("просят дёшево");

  const q = [];
  if (isDesign) q.push("Есть ли макет в Figma?");
  if (isBot) q.push("Какая платформа и нужна ли оплата в боте?");
  if (isParse) q.push("Какие сайты и как часто собирать данные?");
  if (isAI) q.push("Есть ли база знаний и какой объём запросов?");
  if (anyHit(t, ["excel", "таблиц", "sheets"])) q.push("Какие поля и формат выгрузки нужны?");
  q.push("Какие критерии готовности и дедлайн?");
  return { price, timeline, risks, questions: q.slice(0, 4) };
}

/* ---------------- отклик ---------------- */
const isRu = (t) => /[а-яё]/i.test(t || "");
function generateProposal(job) {
  const ru = isRu(`${job.title} ${job.description}`);
  const price = job.budget || (ru ? "по договорённости" : "to be discussed");
  const hits = (job.scoreDetail && job.scoreDetail.hits) || [];
  const focus = hits.length ? (ru ? `Ключевое: ${hits.join(", ")}.` : `Focus: ${hits.join(", ")}.`) : "";
  if (ru) {
    return `Здравствуйте!\n\nГотов взяться за «${job.title}». ${focus}\n\nПлан:\n1) Уточню детали и критерии готовности.\n2) Сделаю первую версию и покажу.\n3) Доведу по правкам и сдам с инструкцией.\n\nСрок: 3–5 дней. Стоимость: ${price}.\n\nГотов начать сегодня — напишите, пришлю уточняющие вопросы.`;
  }
  return `Hi! I can take "${job.title}". ${focus}\n\nPlan:\n1) Clarify details and acceptance criteria.\n2) Deliver a first version for review.\n3) Refine and hand off with docs.\n\nTimeline: 3–5 days. Price: ${price}.\n\nReady to start today — happy to send a few clarifying questions.`;
}

function agentPrompt(job) {
  return `Заказ с фриланс-площадки. Проанализируй и напиши готовый отклик клиенту.\n\nЗаголовок: ${job.title}\nБюджет: ${job.budget || "—"}\nОписание:\n${job.description || "—"}\n\nДай: 1) анализ и риски, 2) цену и срок, 3) готовый отклик клиенту на его языке.`;
}

/* ---------------- действия ---------------- */
function addJob(data) {
  const job = { id: uid(), title: data.title, description: data.description || "",
    budget: data.budget || "", createdAt: nowISO() };
  job.scoreDetail = scoreJob(job);
  job.score = job.scoreDetail.score;
  job.verdict = job.scoreDetail.verdict;
  state.jobs.unshift(job);
  save(); renderJobs(); renderStats();
  return job;
}

function addFromText(text) {
  const lines = text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const title = (lines[0] || "Заказ").slice(0, 90);
  const m = text.match(/(\$|€|₽|usd|eur|руб|rub)\s?\d[\d\s.,]*|\d[\d\s.,]*\s?(\$|€|₽|usd|eur|руб|rub)/i);
  const budget = m ? m[0].replace(/\s+/g, " ").trim() : "";
  const job = addJob({ title, budget, description: text });
  $("#quick-text").value = "";
  toast("Заказ добавлен и оценён");
  openAnalysis(job);
}

function deleteJob(id) {
  state.jobs = state.jobs.filter((j) => j.id !== id);
  state.proposals = state.proposals.filter((p) => p.jobId !== id);
  save(); renderJobs(); renderProposals(); renderStats();
}

function saveProposal(job, body) {
  state.proposals.unshift({ id: uid(), jobId: job ? job.id : null,
    title: job ? job.title : "Заказ", price: job ? (job.budget || "—") : "—",
    body, createdAt: nowISO() });
  save(); renderProposals(); renderStats();
  toast("Отклик сохранён");
}

/* ---------------- модалки ---------------- */
function openAnalysis(job) {
  const d = job.scoreDetail || scoreJob(job);
  const a = estimate(job);
  const tmpl = generateProposal(job);
  openModal("Анализ заказа", `
    <div class="card-meta">Рейтинг: <b>${d.score}/100</b> · ${verdictRu(d.verdict)}</div>
    <p><b>Цена:</b> ${esc(a.price)} &nbsp;·&nbsp; <b>Срок:</b> ${esc(a.timeline)}</p>
    ${a.risks.length ? `<p><b>Риски:</b> ${a.risks.map(esc).join(", ")}</p>` : ""}
    <p><b>Уточнить у клиента:</b></p>
    <ul>${a.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
    <p><b>Шаблон отклика:</b></p>
    <div class="proposal-body">${esc(tmpl)}</div>
  `, `<button class="btn btn-accent" id="an-agent">📋 Задание для агента</button>
      <button class="btn btn-ghost" id="an-tmpl">✍ Сохранить шаблон</button>`);
  $("#an-agent").onclick = () => copyText(agentPrompt(job), "Задание скопировано — вставь в чат с агентом");
  $("#an-tmpl").onclick = () => { saveProposal(job, tmpl); closeModal(); showTab("proposals"); };
}

function openReply(job) {
  openModal("Вставить ответ агента", `
    <p class="muted">Скопируй задание, отправь агенту в чат, а его ответ вставь сюда.</p>
    <textarea id="agent-reply" class="search" style="width:100%;min-height:160px;resize:vertical"
      placeholder="Вставь сюда готовый отклик от агента…"></textarea>
  `, `<button class="btn btn-accent" id="reply-save">Сохранить отклик</button>`);
  $("#reply-save").onclick = () => {
    const body = $("#agent-reply").value.trim();
    if (!body) { toast("Пусто"); return; }
    saveProposal(job, body); closeModal(); showTab("proposals");
  };
}

function openHandoff(p) {
  openModal("Сдать работу", `
    <p class="muted">Что сделано и ссылка на результат — уйдёт клиенту.</p>
    <textarea id="ho-text" class="search" style="width:100%;min-height:130px;resize:vertical"
      placeholder="Готово: …\nСсылка: …"></textarea>
  `, `<button class="btn btn-accent" id="ho-send">📤 Отправить клиенту</button>`);
  $("#ho-send").onclick = () => {
    const t = $("#ho-text").value.trim() || "Работа готова, отправляю результат.";
    shareText(`Здравствуйте! Работа по «${p.title}» готова.\n\n${t}`);
  };
}

/* ---------------- буфер/поделиться ---------------- */
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg || "Скопировано"); }
  catch (e) { toast("Не удалось скопировать"); }
}
async function shareText(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { /* отмена */ } }
  copyText(text, "Скопировано — вставь клиенту");
}

/* ---------------- рендер ---------------- */
function scoreClass(v) { return v === "hot" ? "score-hi" : v === "ok" ? "score-mid" : "score-lo"; }
function verdictRu(v) { return v === "hot" ? "брать" : v === "ok" ? "можно" : "риск"; }

function renderStats() {
  $("#stats").innerHTML = `
    <div class="stat"><div class="stat-val">${state.jobs.length}</div><div class="stat-lbl">заказов</div></div>
    <div class="stat"><div class="stat-val">${state.proposals.length}</div><div class="stat-lbl">откликов</div></div>
    <div class="stat"><div class="stat-val">50</div><div class="stat-lbl">скиллов</div></div>`;
}

function renderJobs() {
  const list = $("#jobs-list");
  if (!state.jobs.length) {
    list.innerHTML = `<div class="empty">Вставь реальный заказ в поле сверху и нажми «Добавить и проанализировать».</div>`;
    return;
  }
  const sorted = [...state.jobs].sort((a, b) => (b.score || 0) - (a.score || 0));
  list.innerHTML = sorted.map((j) => {
    const d = j.scoreDetail || scoreJob(j);
    const chips = d.hits.slice(0, 5).map((h) => `<span class="chip">${esc(h)}</span>`).join("") +
      d.flags.map((f) => `<span class="chip chip-flag">⚠ ${esc(f)}</span>`).join("");
    return `<div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(j.title)}</div>
          <div class="card-meta">${j.budget ? esc(j.budget) : "бюджет не указан"}</div>
        </div>
        <div class="score ${scoreClass(d.verdict)}">${d.score}<br><small>${verdictRu(d.verdict)}</small></div>
      </div>
      ${j.description ? `<div class="card-desc">${esc(j.description.slice(0, 400))}</div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <div class="card-actions">
        <button class="btn btn-accent btn-sm" data-act="an" data-id="${j.id}">🤖 Анализ</button>
        <button class="btn btn-ghost btn-sm" data-act="agent" data-id="${j.id}">📋 Агенту</button>
        <button class="btn btn-ghost btn-sm" data-act="reply" data-id="${j.id}">📥 Ответ</button>
        <button class="btn btn-ghost btn-sm" data-act="send" data-id="${j.id}">📤 Отправить</button>
        <button class="btn btn-danger btn-sm" data-act="del" data-id="${j.id}">Удалить</button>
      </div>
    </div>`;
  }).join("");
}

function renderProposals() {
  const list = $("#proposals-list");
  if (!state.proposals.length) {
    list.innerHTML = `<div class="empty">Откликов пока нет. Сгенерируй шаблон или вставь ответ агента.</div>`;
    return;
  }
  list.innerHTML = state.proposals.map((p) => `<div class="card">
    <div class="card-head">
      <div class="card-title">${esc(p.title)}</div>
      <div class="card-meta">${esc(p.price)}</div>
    </div>
    <div class="proposal-body">${esc(p.body)}</div>
    <div class="card-actions">
      <button class="btn btn-accent btn-sm" data-act="send" data-id="${p.id}">📤 Отправить клиенту</button>
      <button class="btn btn-ghost btn-sm" data-act="handoff" data-id="${p.id}">🚀 Сдать работу</button>
      <button class="btn btn-ghost btn-sm" data-act="copy" data-id="${p.id}">Копировать</button>
      <button class="btn btn-danger btn-sm" data-act="del" data-id="${p.id}">Удалить</button>
    </div>
  </div>`).join("");
}

/* ---------------- лента (автосбор через GitHub Actions) ---------------- */
let feed = { updated: null, items: [] };
let feedLang = "all";
let feedLimit = 40;

function detectLang(text) {
  const t = String(text || "");
  const cyr = (t.match(/[а-яёіїєґ]/gi) || []).length;
  const lat = (t.match(/[a-z]/gi) || []).length;
  if (!cyr && !lat) return "other";
  return cyr >= (cyr + lat) * 0.25 ? "ru" : "en";
}
function langRank(l) { return l === "ru" ? 0 : l === "en" ? 1 : 2; }
function langBadge(l) { return l === "ru" ? "RU" : l === "en" ? "EN" : "··"; }

async function loadFeed(force) {
  const meta = $("#feed-meta");
  if (meta) meta.textContent = "Загрузка ленты…";
  try {
    const res = await fetch(`./jobs.json${force ? "?t=" + Date.now() : ""}`, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    feed.items = (data.items || []).map((it) => {
      const d = scoreJob(it);
      return { ...it, lang: it.lang || detectLang(`${it.title} ${it.description}`), scoreDetail: d, score: d.score, verdict: d.verdict };
    });
    feed.updated = data.updated || null;
    feedLimit = 40;
    renderFeed();
  } catch (e) {
    if (meta) meta.textContent = "Лента не собрана. Запусти Actions → pages → Run workflow.";
    const list = $("#feed-list");
    if (list) list.innerHTML = `<div class="empty">Лента появится после первого запуска GitHub Actions (или подожди пару минут).</div>`;
  }
}

function renderFeed() {
  const meta = $("#feed-meta");
  const ruN = feed.items.filter((x) => x.lang === "ru").length;
  const enN = feed.items.filter((x) => x.lang === "en").length;
  if (meta) {
    const when = feed.updated ? new Date(feed.updated).toLocaleString() : "—";
    meta.textContent = `Обновлено: ${when} · ${feed.items.length} заказов · RU ${ruN} / EN ${enN}`;
  }
  const q = (($("#feed-search") && $("#feed-search").value) || "").toLowerCase();
  const items = feed.items
    .filter((it) => feedLang === "all" || it.lang === feedLang)
    .filter((it) => !q || (it.title + " " + it.description + " " + (it.tags || []).join(" ") + " " + it.source).toLowerCase().includes(q))
    .sort((a, b) => langRank(a.lang) - langRank(b.lang) || b.score - a.score);
  const list = $("#feed-list");
  if (!list) return;
  if (!items.length) {
    list.innerHTML = `<div class="empty">Ничего не найдено.</div>`;
    return;
  }
  const shown = items.slice(0, feedLimit);
  const more = items.length > shown.length
    ? `<div style="text-align:center;margin-top:12px"><button class="btn btn-ghost" data-act="more">Показать ещё (${items.length - shown.length})</button></div>`
    : "";
  list.innerHTML = shown.map((it) => {
    const chips = (it.tags || []).slice(0, 6).map((t) => `<span class="chip">${esc(t)}</span>`).join("");
    const inWork = state.jobs.some((j) => j.url && j.url === it.url);
    return `<div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(it.title)}</div>
          <div class="card-meta"><span class="badge">${esc(it.source)}</span> · <span class="badge">${langBadge(it.lang)}</span>${it.budget ? " · " + esc(it.budget) : ""}</div>
        </div>
        <div class="score ${scoreClass(it.verdict)}">${it.score}<br><small>${verdictRu(it.verdict)}</small></div>
      </div>
      ${it.description ? `<div class="card-desc">${esc(it.description.slice(0, 320))}</div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <div class="card-actions">
        <button class="btn btn-accent btn-sm" data-act="take" data-id="${it.id}">${inWork ? "✓ В работе" : "➕ В работу"}</button>
        <button class="btn btn-ghost btn-sm" data-act="agent" data-id="${it.id}">📋 Агенту</button>
        <a class="btn btn-ghost btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">Открыть</a>
      </div>
    </div>`;
  }).join("") + more;
}

const SOURCES = [
  { name: "Freelancehunt", url: "https://freelancehunt.com/projects", note: "RU/UA, много цифровых задач" },
  { name: "Kwork", url: "https://kwork.ru/projects", note: "RU, заказы на кворки" },
  { name: "FL.ru", url: "https://www.fl.ru/projects/", note: "RU, классика фриланса" },
  { name: "Habr Freelance", url: "https://freelance.habr.com/tasks", note: "RU, IT-задачи" },
  { name: "Upwork", url: "https://www.upwork.com/nx/find-work/", note: "EN, мировые заказы" },
  { name: "We Work Remotely", url: "https://weworkremotely.com/", note: "EN, удалёнка/IT" },
];
function renderSources() {
  $("#sources-list").innerHTML = SOURCES.map((s) => `<div class="card">
    <div class="card-head">
      <div>
        <div class="card-title">${esc(s.name)}</div>
        <div class="card-meta">${esc(s.note)}</div>
      </div>
    </div>
    <div class="card-actions">
      <a class="btn btn-accent btn-sm" href="${esc(s.url)}" target="_blank" rel="noopener">Открыть</a>
    </div>
  </div>`).join("");
}

let catalog = [];
async function loadCatalog() {
  try { catalog = await (await fetch("./catalog.json")).json(); } catch (e) { catalog = []; }
  renderSkills();
}
function renderSkills() {
  const q = ($("#skill-search").value || "").toLowerCase();
  const items = catalog.filter((c) =>
    !q || (c.name + " " + c.category + " " + c.description).toLowerCase().includes(q));
  $("#skills-count").textContent = `${items.length} из ${catalog.length}`;
  $("#skills-list").innerHTML = items.map((c) => `<div class="skill">
    <div class="skill-num">${c.id}</div>
    <div>
      <div class="skill-name">${esc(c.name)}</div>
      <div class="skill-cat">${esc(c.category)}</div>
      <div class="skill-desc">${esc(c.description)}</div>
    </div>
  </div>`).join("");
}

/* ---------------- UI ---------------- */
function showTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".view").forEach((v) => v.classList.toggle("hidden", v.id !== `view-${name}`));
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add("hidden"), 2200);
}
function openModal(title, bodyHtml, footHtml) {
  $("#modal-title").textContent = title;
  $("#modal-body").innerHTML = bodyHtml;
  $("#modal-foot").innerHTML = footHtml || "";
  $("#modal").classList.remove("hidden");
}
function closeModal() { $("#modal").classList.add("hidden"); }

/* ---------------- события ---------------- */
$("#btn-analyze").onclick = () => {
  const text = $("#quick-text").value.trim();
  if (!text) { toast("Вставь заказ"); return; }
  addFromText(text);
};
$("#add-job-form").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  addJob({ title: f.title.value.trim(), budget: f.budget.value.trim(), description: f.description.value.trim() });
  f.reset();
};
$("#modal-close").onclick = closeModal;
$("#tabs").addEventListener("click", (e) => {
  const t = e.target.closest(".tab"); if (t) showTab(t.dataset.tab);
});
$("#jobs-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const j = state.jobs.find((x) => x.id === b.dataset.id);
  if (!j) return;
  if (b.dataset.act === "an") openAnalysis(j);
  if (b.dataset.act === "agent") copyText(agentPrompt(j), "Задание скопировано — вставь в чат с агентом");
  if (b.dataset.act === "reply") openReply(j);
  if (b.dataset.act === "send") {
    const p = state.proposals.find((x) => x.jobId === j.id);
    shareText(p ? p.body : generateProposal(j));
  }
  if (b.dataset.act === "del") deleteJob(j.id);
});
$("#proposals-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const p = state.proposals.find((x) => x.id === b.dataset.id);
  if (!p) return;
  if (b.dataset.act === "send") shareText(p.body);
  if (b.dataset.act === "handoff") openHandoff(p);
  if (b.dataset.act === "copy") copyText(p.body);
  if (b.dataset.act === "del") {
    state.proposals = state.proposals.filter((x) => x.id !== b.dataset.id);
    save(); renderProposals(); renderStats();
  }
});
$("#skill-search").addEventListener("input", renderSkills);
$("#btn-feed-refresh").onclick = () => loadFeed(true);
$("#feed-lang-filter").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-lang]"); if (!b) return;
  feedLang = b.dataset.lang;
  feedLimit = 40;
  $$("#feed-lang-filter button").forEach((x) => {
    const on = x.dataset.lang === feedLang;
    x.classList.toggle("btn-accent", on);
    x.classList.toggle("btn-ghost", !on);
  });
  renderFeed();
});
$("#feed-search").addEventListener("input", () => { feedLimit = 40; renderFeed(); });
$("#feed-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  if (b.dataset.act === "more") { feedLimit += 40; renderFeed(); return; }
  const it = feed.items.find((x) => x.id === b.dataset.id);
  if (!it) return;
  if (b.dataset.act === "take") {
    if (state.jobs.some((j) => j.url === it.url)) { toast("Уже в работе"); return; }
    const job = addJob({ title: it.title, budget: it.budget, description: it.description });
    job.url = it.url; save();
    renderFeed(); openAnalysis(job); showTab("jobs");
  }
  if (b.dataset.act === "agent") copyText(agentPrompt(it), "Задание скопировано — вставь в чат с агентом");
});

/* PWA */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js?v=8").catch(() => {}));
}
let deferredPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); deferredPrompt = e;
  const b = $("#btn-install"); if (b) b.hidden = false;
});
$("#btn-install").onclick = async () => {
  if (!deferredPrompt) { toast("Меню браузера → «Установить приложение»"); return; }
  deferredPrompt.prompt(); await deferredPrompt.userChoice;
  deferredPrompt = null; $("#btn-install").hidden = true;
};

/* init */
load();
renderStats(); renderJobs(); renderProposals(); renderSources();
loadCatalog();
loadFeed();
