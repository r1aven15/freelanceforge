/* FreelanceForge — статическая версия для GitHub Pages.
   Всё работает в браузере: данные в localStorage, сервер не нужен. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nowISO = () => new Date().toISOString();

const LS_STATE = "ff_state_v2";
const LS_LLM = "ff_llm_v1";

const DEMO = [
  { title: "Лендинг для SaaS на React", budget: "600 USD",
    description: "Нужен современный адаптивный лендинг с анимациями, формой заявки и подключением к CRM. Есть дизайн в Figma. Срок 10 дней." },
  { title: "Telegram-бот для доставки еды", budget: "300 USD",
    description: "Бот принимает заказы, отправляет их в Google Sheets, принимает оплату. Python, aiogram." },
  { title: "Парсинг цен конкурентов в Excel", budget: "120 USD",
    description: "Собрать цены с 3 сайтов по расписанию и выгружать в Excel. Python, scraping, автоматизация." },
  { title: "ИИ-ассистент для поддержки клиентов", budget: "800 USD",
    description: "Чат-бот на GPT с базой знаний компании, интеграция с сайтом через API." },
  { title: "Оформление презентации для инвестора", budget: "150 USD",
    description: "Дизайн 15 слайдов, тексты на русском, PDF и PPTX. Копирайтинг и презентация." },
];

let state = { jobs: [], proposals: [], messages: [] };

/* ---------------- хранилище ---------------- */
function load() {
  try { state = JSON.parse(localStorage.getItem(LS_STATE)) || state; } catch (e) { /* ignore */ }
  state.jobs = state.jobs || [];
  state.proposals = state.proposals || [];
  state.messages = state.messages || [];
}
function save() { localStorage.setItem(LS_STATE, JSON.stringify(state)); }
function getLLM() {
  try { return JSON.parse(localStorage.getItem(LS_LLM)) || {}; } catch (e) { return {}; }
}
function setLLM(cfg) { localStorage.setItem(LS_LLM, JSON.stringify(cfg)); }

/* ---------------- оценка заказа ---------------- */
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
  for (const [k, w] of Object.entries(KW)) if (text.includes(k)) { pts += w; hits.push(k); }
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

/* ---------------- предложение ---------------- */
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

/* ---------------- действия ---------------- */
function addJob(data) {
  const job = { id: uid(), title: data.title, description: data.description || "",
    budget: data.budget || "", createdAt: nowISO() };
  job.scoreDetail = scoreJob(job);
  job.score = job.scoreDetail.score;
  job.verdict = job.scoreDetail.verdict;
  state.jobs.unshift(job);
  save(); renderJobs(); renderStats();
  toast("Заказ добавлен и оценён");
}
function seedDemo() {
  DEMO.forEach((d) => {
    const job = { id: uid(), title: d.title, description: d.description,
      budget: d.budget, createdAt: nowISO() };
    job.scoreDetail = scoreJob(job);
    job.score = job.scoreDetail.score;
    job.verdict = job.scoreDetail.verdict;
    state.jobs.unshift(job);
  });
  save(); renderJobs(); renderStats();
  toast("Добавлены демо-заказы");
}
function deleteJob(id) {
  state.jobs = state.jobs.filter((j) => j.id !== id);
  state.proposals = state.proposals.filter((p) => p.jobId !== id);
  save(); renderJobs(); renderProposals(); renderStats();
}
function makeProposal(jobId) {
  const job = state.jobs.find((j) => j.id === jobId);
  if (!job) return;
  const body = generateProposal(job);
  state.proposals.unshift({ id: uid(), jobId, title: job.title,
    price: job.budget || "—", body, createdAt: nowISO() });
  save(); renderProposals(); renderStats();
  toast("Предложение готово");
  showTab("proposals");
}

/* ---------------- рендер ---------------- */
function scoreClass(v) { return v === "hot" ? "score-hi" : v === "ok" ? "score-mid" : "score-lo"; }
function verdictRu(v) { return v === "hot" ? "брать" : v === "ok" ? "можно" : "риск"; }

function renderStats() {
  const skills = 50;
  $("#stats").innerHTML = `
    <div class="stat"><div class="stat-val">${state.jobs.length}</div><div class="stat-lbl">заказов</div></div>
    <div class="stat"><div class="stat-val">${state.proposals.length}</div><div class="stat-lbl">предложений</div></div>
    <div class="stat"><div class="stat-val">${skills}</div><div class="stat-lbl">скиллов</div></div>`;
}

function renderJobs() {
  const list = $("#jobs-list");
  if (!state.jobs.length) {
    list.innerHTML = `<div class="empty">Пока пусто. Нажми «Демо» или добавь заказ.</div>`;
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
      ${j.description ? `<div class="card-desc">${esc(j.description)}</div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <div class="card-actions">
        <button class="btn btn-accent btn-sm" data-act="ai" data-id="${j.id}">🤖 ИИ-анализ</button>
        <button class="btn btn-ghost btn-sm" data-act="prop" data-id="${j.id}">✍ Шаблон</button>
        <button class="btn btn-danger btn-sm" data-act="del" data-id="${j.id}">Удалить</button>
      </div>
    </div>`;
  }).join("");
}

function renderProposals() {
  const list = $("#proposals-list");
  if (!state.proposals.length) {
    list.innerHTML = `<div class="empty">Предложений пока нет. Сгенерируй из заказа.</div>`;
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
      <button class="btn btn-ghost btn-sm" data-act="copy" data-id="${p.id}">Копировать</button>
      <button class="btn btn-danger btn-sm" data-act="pdel" data-id="${p.id}">Удалить</button>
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

function renderChat() {
  const box = $("#chat-messages");
  box.innerHTML = state.messages.map((m) => `<div class="msg msg-${m.role}">
    <div>${esc(m.body)}</div>
    <div class="msg-time">${new Date(m.createdAt).toLocaleTimeString()}</div>
  </div>`).join("");
  box.scrollTop = box.scrollHeight;
}

function renderLLMPill() {
  const cfg = getLLM();
  const pill = $("#llm-pill");
  if (cfg.key && cfg.base) { pill.textContent = "LLM: подключён"; pill.className = "pill pill-ok"; }
  else { pill.textContent = "LLM: офлайн"; pill.className = "pill pill-muted"; }
}

/* ---------------- чат ---------------- */
const SYS = "Ты исполнитель AI-фриланс-студии FreelanceForge. Помни контекст, отвечай кратко, по делу, на языке пользователя. Предложи план из 3 шагов и один уточняющий вопрос.";

async function llmReply() {
  const cfg = getLLM();
  if (!cfg.base || !cfg.key) return null;
  const base = cfg.base.replace(/\/+$/, "");
  const history = state.messages.slice(-12).map((m) => ({
    role: m.role === "user" ? "user" : "assistant", content: m.body,
  }));
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({
      model: cfg.model || "meta-llama/llama-3.1-8b-instruct:free",
      messages: [{ role: "system", content: SYS }, ...history],
      max_tokens: 600,
    }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  return (data.choices && data.choices[0] && data.choices[0].message.content || "").trim() || null;
}

async function sendChat(text) {
  state.messages.push({ id: uid(), role: "user", body: text, createdAt: nowISO() });
  save(); renderChat();
  let answer = null;
  try { answer = await llmReply(); }
  catch (e) { answer = `⚠ Не удалось получить ответ LLM (${e.message}). Проверь ключ/сеть в ⚙.`; }
  if (!answer) {
    answer = `Принял: «${text.slice(0, 150)}».\n\nПлан:\n1) Уточню детали\n2) Соберу результат\n3) Сдам с инструкцией\n\nЧто важнее сделать первым?`;
  }
  state.messages.push({ id: uid(), role: "agent", body: answer, createdAt: nowISO() });
  save(); renderChat();
}

/* ---------------- ИИ-анализ заказа и отправка клиенту ---------------- */
async function llmOnce(system, user, maxTokens = 700) {
  const cfg = getLLM();
  if (!cfg.base || !cfg.key) throw new Error("нужен ключ в ⚙");
  const base = cfg.base.replace(/\/+$/, "");
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
    body: JSON.stringify({
      model: cfg.model || "meta-llama/llama-3.1-8b-instruct:free",
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  return ((data.choices && data.choices[0] && data.choices[0].message.content) || "").trim();
}

const ANALYZE_SYS = "Ты опытный фрилансер-исполнитель и переговорщик. Тебе дают сообщение клиента или заказ. Ответь строго по структуре:\n1) АНАЛИЗ: выполнимо ли, риски, что уточнить (3-5 пунктов).\n2) ОЦЕНКА: цена и срок.\n3) ---ОТВЕТ КЛИЕНТУ---\nГотовый ответ клиенту на его языке: вежливо, кратко, с планом из 3 шагов и одним уточняющим вопросом. Не выдумывай факты.";

function clientPart(answer) {
  const parts = String(answer).split(/---\s*ОТВЕТ КЛИЕНТУ\s*---/i);
  return (parts[1] || answer).trim();
}

async function analyzeOrder(text) {
  if (!text || !text.trim()) { toast("Вставь текст заказа"); return; }
  const hint = $("#quick-hint");
  if (hint) hint.textContent = "думаю…";
  try {
    const answer = await llmOnce(ANALYZE_SYS, text.trim());
    openAnalysisModal(text.trim(), answer);
  } catch (e) {
    toast("Ошибка: " + e.message);
    if (String(e.message).includes("ключ")) openSettings();
  } finally {
    if (hint) hint.textContent = "нужен бесплатный ключ в ⚙";
  }
}

function openAnalysisModal(orderText, answer) {
  openModal("Анализ и ответ клиенту",
    `<div class="proposal-body">${esc(answer)}</div>`,
    `<button class="btn btn-accent" id="an-send">📤 Отправить клиенту</button>
     <button class="btn btn-ghost" id="an-save">💾 Сохранить заказ</button>`);
  $("#an-send").onclick = () => shareText(clientPart(answer));
  $("#an-save").onclick = () => {
    addJob({ title: orderText.slice(0, 60), description: orderText });
    state.proposals.unshift({ id: uid(), jobId: null, title: orderText.slice(0, 60),
      price: "—", body: clientPart(answer), createdAt: nowISO() });
    save(); renderProposals(); renderStats();
    closeModal(); showTab("proposals");
  };
}

async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { /* отмена */ }
  }
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    toast("Скопировано — вставь клиенту");
  } else toast("Скопируй вручную");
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

function openSettings() {
  const c = getLLM();
  openModal("Настройки LLM (бесплатно)", `
    <p class="muted">Вставь ключ OpenRouter или Groq. Ключ хранится только в этом браузере.</p>
    <label>Base URL<br><input id="s-base" class="search" style="width:100%" value="${esc(c.base || "https://openrouter.ai/api/v1")}" /></label>
    <label>API Key<br><input id="s-key" class="search" style="width:100%" value="${esc(c.key || "")}" placeholder="sk-or-... или gsk_..." /></label>
    <label>Model<br><input id="s-model" class="search" style="width:100%" value="${esc(c.model || "meta-llama/llama-3.1-8b-instruct:free")}" /></label>
    <p class="muted" style="margin-top:10px">OpenRouter: openrouter.ai/keys · Groq: console.groq.com (для Groq base = https://api.groq.com/openai/v1, model = llama-3.1-8b-instant)</p>
  `, `<button class="btn btn-accent" id="s-save">Сохранить</button>`);
  $("#s-save").onclick = () => {
    setLLM({ base: $("#s-base").value.trim(), key: $("#s-key").value.trim(), model: $("#s-model").value.trim() });
    renderLLMPill(); closeModal(); toast("Настройки сохранены");
  };
}

/* ---------------- события ---------------- */
$("#add-job-form").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  addJob({ title: f.title.value.trim(), budget: f.budget.value.trim(), description: f.description.value.trim() });
  f.reset();
};
$("#btn-seed").onclick = seedDemo;
$("#btn-settings").onclick = openSettings;
$("#modal-close").onclick = closeModal;
$("#tabs").addEventListener("click", (e) => {
  const t = e.target.closest(".tab"); if (t) showTab(t.dataset.tab);
});
$("#btn-analyze").onclick = () => analyzeOrder($("#quick-text").value);
$("#jobs-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  if (b.dataset.act === "prop") makeProposal(b.dataset.id);
  if (b.dataset.act === "ai") {
    const j = state.jobs.find((x) => x.id === b.dataset.id);
    if (j) analyzeOrder(`${j.title}\n${j.description || ""}\nБюджет: ${j.budget || "—"}`);
  }
  if (b.dataset.act === "del") deleteJob(b.dataset.id);
});
$("#proposals-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  if (b.dataset.act === "send") {
    const p = state.proposals.find((x) => x.id === b.dataset.id);
    if (p) shareText(p.body);
  }
  if (b.dataset.act === "copy") {
    const p = state.proposals.find((x) => x.id === b.dataset.id);
    navigator.clipboard && navigator.clipboard.writeText(p.body);
    toast("Скопировано");
  }
  if (b.dataset.act === "pdel") {
    state.proposals = state.proposals.filter((x) => x.id !== b.dataset.id);
    save(); renderProposals(); renderStats();
  }
});
$("#skill-search").addEventListener("input", renderSkills);
$("#chat-form").onsubmit = async (e) => {
  e.preventDefault();
  const inp = e.target.body;
  const text = inp.value.trim(); if (!text) return;
  inp.value = "";
  await sendChat(text);
};

/* PWA */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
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
renderStats(); renderJobs(); renderProposals(); renderChat(); renderLLMPill();
loadCatalog();
