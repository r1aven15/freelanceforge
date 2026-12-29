/* FreelanceForge — экраны: карточки, лента, профиль, события. */
"use strict";

/* ---------------- рендер ---------------- */
function scoreClass(v) { return v === "hot" ? "score-hi" : v === "ok" ? "score-mid" : "score-lo"; }
function verdictRu(v) { return v === "hot" ? "брать" : v === "ok" ? "можно" : v === "stop" ? "не брать" : "риск"; }
function shortText(s, n) { s = String(s || ""); return s.length > n ? s.slice(0, n).trim() + "…" : s; }
function statusBadge(j) {
  const cls = { new: "badge-new", ready: "badge-scored", sent: "badge-proposal_sent", replied: "badge-proposal_sent",
    won: "badge-won", done: "badge-delivered", paid: "badge-paid", lost: "badge-lost" }[j.status] || "badge-new";
  return `<span class="badge ${cls}">${esc(statusLabel(j.status))}</span>`;
}

/* Перевод зарубежных заказов на русский (кнопка есть у заказа с не-русским текстом) */
function needTranslate(job) {
  return isForeign(job) || !isRu(`${job.title || ""} ${job.description || ""}`);
}
async function toggleJobTranslate(job, btn) {
  if (job.trRu) { job.trRu = ""; save(); renderJobs(); return; }
  btn.disabled = true; btn.textContent = "Перевожу…";
  try {
    job.trRu = await translateToRu(`${job.title || ""}\n\n${job.description || ""}`);
    save(); renderJobs(); renderStats();
    toast("Текст переведён");
  } catch (e) {
    btn.disabled = false; btn.textContent = "🌐 Перевести";
    toast("Не удалось перевести. Проверь интернет.");
  }
}

function renderStats() {
  const open = state.jobs.filter(isOpen).length;
  const waiting = state.jobs.filter(isWaiting).length;
  const remind = state.jobs.filter(needsReminder).length;
  const paidUsd = state.jobs.filter((j) => j.status === "paid")
    .reduce((sum, j) => sum + ((rescore(j), j.scoreDetail.budget ? j.scoreDetail.budget.usd : 0)), 0);
  $("#stats").innerHTML = `
    <div class="stat"><div class="stat-val">${open}</div><div class="stat-lbl">в работе</div></div>
    <div class="stat"><div class="stat-val">${waiting}${remind ? ` <small style="color:var(--amber)">⏰${remind}</small>` : ""}</div><div class="stat-lbl">ждём ответ</div></div>
    <div class="stat"><div class="stat-val">${state.proposals.length}</div><div class="stat-lbl">откликов</div></div>
    <div class="stat"><div class="stat-val">$${fmtUsd(paidUsd)}</div><div class="stat-lbl">оплачено</div></div>`;
}

function renderJobs() {
  const list = $("#jobs-list");
  if (!state.jobs.length) {
    list.innerHTML = `<div class="empty">Вставь заказ в поле сверху или возьми его из «Ленты».</div>`;
    return;
  }
  const sorted = [...state.jobs].sort((a, b) =>
    (isOpen(a) ? 0 : 1) - (isOpen(b) ? 0 : 1) || (b.score || 0) - (a.score || 0));
  list.innerHTML = sorted.map((j) => {
    const d = j.scoreDetail || scoreJob(j);
    const chips = d.cats.map((c) => `<span class="chip chip-cat">${esc(c)}</span>`).join("") +
      d.stops.map((s) => `<span class="chip chip-flag">⛔ ${esc(s)}</span>`).join("") +
      d.flags.map((f) => `<span class="chip chip-flag">⚠ ${esc(f)}</span>`).join("");
    const opts = Object.entries(STATUSES).map(([k, v]) =>
      `<option value="${k}"${j.status === k ? " selected" : ""}>${esc(v)}</option>`).join("");
    const desc = (j.description || "").trim();
    const workBtn = ["won", "done"].includes(j.status)
      ? `<button class="btn btn-accent btn-sm" data-act="work" data-id="${j.id}">🚀 Сделать (Freebuff)</button>` : "";
    const remindBtn = needsReminder(j)
      ? `<button class="btn btn-ghost btn-sm" data-act="remind" data-id="${j.id}">⏰ Напомнить</button>` : "";
    const needTr = needTranslate(j);
    return `<div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(j.title)}</div>
          <div class="card-meta">
            ${statusBadge(j)}
            ${j.source ? `<span class="badge badge-new">${esc(j.source)}</span>` : ""}
            <span>${esc(budgetLine(j))}</span>
          </div>
        </div>
        <div class="score ${scoreClass(d.verdict)}">${d.score}<br><small>${verdictRu(d.verdict)}</small></div>
      </div>
      ${desc ? `<div class="card-desc">${esc(shortText(desc, 320))}</div>` : ""}
      ${j.trRu ? `<div class="card-desc" style="border-left:3px solid var(--accent);padding-left:8px"><b>Перевод:</b> ${esc(j.trRu)}</div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      ${j.notes ? `<div class="muted" style="margin-top:8px">📝 ${esc(shortText(j.notes, 140))}</div>` : ""}
      <div class="card-actions" style="align-items:center">
        <select class="status-sel" data-act="status" data-id="${j.id}" title="Статус заказа">${opts}</select>
        <button class="btn btn-accent btn-sm" data-act="an" data-id="${j.id}">🤖 Анализ</button>
        <button class="btn btn-ghost btn-sm" data-act="agent" data-id="${j.id}">📋 Задание</button>
        <button class="btn btn-ghost btn-sm" data-act="reply" data-id="${j.id}">📥 Ответ</button>
        <button class="btn btn-ghost btn-sm" data-act="send" data-id="${j.id}">📤 Отправить</button>
        ${needTr ? `<button class="btn btn-ghost btn-sm" data-act="tr" data-id="${j.id}">${j.trRu ? "🌐 Скрыть перевод" : "🌐 Перевести"}</button>` : ""}
        ${workBtn}${remindBtn}
        <button class="btn btn-danger btn-sm" data-act="del" data-id="${j.id}">✕</button>
      </div>
    </div>`;
  }).join("");
}

function renderProposals() {
  const list = $("#proposals-list");
  if (!state.proposals.length) {
    list.innerHTML = `<div class="empty">Откликов пока нет. Сгенерируй шаблон или вставь ответ ИИ.</div>`;
    return;
  }
  list.innerHTML = state.proposals.map((p) => `<div class="card">
    <div class="card-head">
      <div class="card-title">${esc(p.title)}</div>
      <div class="card-meta">${esc(p.price || "")} · ${new Date(p.createdAt).toLocaleDateString("ru-RU")}</div>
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
let feedRegion = "all";
let feedSuitable = true;
let feedLimit = 40;

async function loadFeed(force) {
  const meta = $("#feed-meta");
  if (meta) meta.textContent = "Загрузка ленты…";
  try {
    const res = await fetch(`./jobs.json${force ? "?t=" + Date.now() : ""}`, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    feed.items = (data.items || []).map((it) => {
      const d = scoreJob(it);
      const region = it.region || (isForeign(it) ? "foreign" : "ru");
      return { ...it, region, lang: it.lang || (isRu(`${it.title} ${it.description}`) ? "ru" : "en"), scoreDetail: d, score: d.score, verdict: d.verdict };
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

function feedVisible() {
  const q = (($("#feed-search") && $("#feed-search").value) || "").toLowerCase().trim();
  return feed.items
    .filter((it) => feedRegion === "all" || (it.region || (isForeign(it) ? "foreign" : "ru")) === feedRegion)
    .filter((it) => feedLang === "all" || it.lang === feedLang)
    .filter((it) => !feedSuitable || (it.score >= 45 && it.verdict !== "stop"))
    .filter((it) => !q || (it.title + " " + it.description + " " + (it.cats || []).join(" ") + " " + it.source).toLowerCase().includes(q))
    .sort((a, b) => (a.region === "ru" ? 0 : 1) - (b.region === "ru" ? 0 : 1) || b.score - a.score);
}

function renderFeed() {
  const meta = $("#feed-meta");
  const ruN = feed.items.filter((x) => (x.region || (isForeign(x) ? "foreign" : "ru")) === "ru").length;
  const forN = feed.items.length - ruN;
  if (meta) {
    const when = feed.updated ? new Date(feed.updated).toLocaleString("ru-RU") : "—";
    meta.textContent = `Обновлено: ${when} · ${feed.items.length} заказов · 🇷🇺 русские сайты ${ruN} / 🌍 зарубежные ${forN}`;
  }
  const items = feedVisible();
  const list = $("#feed-list");
  if (!list) return;
  if (!items.length) {
    list.innerHTML = `<div class="empty">Подходящих заказов нет. Нажми «Все сайты» или сними «Только подходящие».</div>`;
    return;
  }
  const shown = items.slice(0, feedLimit);
  const more = items.length > shown.length
    ? `<div style="text-align:center;margin-top:12px"><button class="btn btn-ghost" data-act="more">Показать ещё (${items.length - shown.length})</button></div>`
    : "";
  list.innerHTML = shown.map((it) => {
    const d = it.scoreDetail;
    const chips = (d.cats || []).map((c) => `<span class="chip chip-cat">${esc(c)}</span>`).join("") +
      (it.tags || []).slice(0, 3).map((t) => `<span class="chip">${esc(t)}</span>`).join("");
    const inWork = state.jobs.some((j) => j.url && j.url === it.url);
    const foreign = (it.region || (isForeign(it) ? "foreign" : "ru")) === "foreign";
    const needTr = needTranslate(it);
    return `<div class="card">
      <div class="card-head">
        <div>
          <div class="card-title">${esc(it.title)}</div>
          <div class="card-meta"><span class="badge badge-new">${esc(it.source)}</span> · <span class="badge badge-scored">${foreign ? "🌍 зарубеж" : "🇷🇺 RU"}</span>${it.budget ? " · " + esc(budgetLine(it)) : ""}</div>
        </div>
        <div class="score ${scoreClass(it.verdict)}">${it.score}<br><small>${verdictRu(it.verdict)}</small></div>
      </div>
      ${foreign ? `<div class="card-desc" style="color:#f5a623">🌍 Зарубежная площадка: английский язык, вывести деньги сложнее (комиссия, Payoneer/PayPal).</div>` : ""}
      ${it.description ? `<div class="card-desc">${esc(shortText(it.description, 300))}</div>` : ""}
      ${it.trRu ? `<div class="card-desc" style="border-left:3px solid var(--accent);padding-left:8px"><b>Перевод:</b> ${esc(shortText(it.trRu, 900))}</div>` : ""}
      ${chips ? `<div class="chips">${chips}</div>` : ""}
      <div class="card-actions">
        <button class="btn btn-accent btn-sm" data-act="take" data-id="${it.id}">${inWork ? "✓ В работе" : "➕ В работу"}</button>
        <button class="btn btn-ghost btn-sm" data-act="agent" data-id="${it.id}">📋 Задание</button>
        ${needTr ? `<button class="btn btn-ghost btn-sm" data-act="tr" data-id="${it.id}">${it.trRu ? "🌐 Скрыть перевод" : "🌐 Перевести"}</button>` : ""}
        <a class="btn btn-ghost btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">Открыть</a>
      </div>
    </div>`;
  }).join("") + more;
}

const SOURCES = [
  { group: "ru", name: "Kwork", url: "https://kwork.ru/projects", note: "много разовых заказов; отклик в один клик — главный источник для старта" },
  { group: "ru", name: "Freelancehunt", url: "https://freelancehunt.com/projects", note: "цифровые задачи (лента собирает его сама)" },
  { group: "ru", name: "Freelance.ua", url: "https://freelance.ua/orders/", note: "цифровые задачи (лента собирает его сама)" },
  { group: "ru", name: "FL.ru", url: "https://www.fl.ru/projects/", note: "классика русского фриланса" },
  { group: "ru", name: "Telegram-чаты с заказами", url: "https://t.me/s/freelance_zakazy", note: "быстрые мелкие задачи; вставь текст заказа на вкладке «Заказы»" },
  { group: "foreign", name: "Freelancer.com", url: "https://www.freelancer.com/jobs/", note: "мировые заказы, английский (лента собирает его сама)" },
  { group: "foreign", name: "Upwork", url: "https://www.upwork.com/nx/find-work/", note: "мировые заказы, английский" },
];
function renderSources() {
  const card = (s) => `<div class="card">
    <div class="card-head">
      <div>
        <div class="card-title">${esc(s.name)}</div>
        <div class="card-meta">${esc(s.note)}</div>
      </div>
    </div>
    <div class="card-actions">
      <a class="btn btn-${s.group === "ru" ? "accent" : "ghost"} btn-sm" href="${esc(s.url)}" target="_blank" rel="noopener">Открыть</a>
    </div>
  </div>`;
  const ru = SOURCES.filter((s) => s.group === "ru").map(card).join("");
  const fo = SOURCES.filter((s) => s.group === "foreign").map(card).join("");
  $("#sources-list").innerHTML = `
    <h3 style="margin:6px 0">🇷🇺 Русские площадки</h3>
    <p class="muted">Оплата в рублях и гривнах, переписка по-русски — начинать лучше здесь.</p>
    <div class="cards">${ru}</div>
    <h3 style="margin:18px 0 6px">🌍 Зарубежные площадки</h3>
    <p class="muted">Сложнее: переписка на английском, комиссия площадки и вывод денег через Payoneer или PayPal. Берите, только если заказ крупный.</p>
    <div class="cards">${fo}</div>`;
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

/* ---------------- профиль и данные ---------------- */
function fillProfile() {
  const p = state.profile;
  $("#pf-name").value = p.name || ""; $("#pf-city").value = p.city || "";
  $("#pf-rate").value = p.rate || ""; $("#pf-email").value = p.email || "";
  $("#pf-portfolio").value = p.portfolio || ""; $("#pf-kwork").value = p.kwork || "";
  $("#pf-skills").value = p.skills || ""; $("#pf-about").value = p.about || "";
  $("#pf-hint").textContent = `Заказов сохранено: ${state.jobs.length}, откликов: ${state.proposals.length}. Данные лежат только в этом телефоне — делай экспорт, чтобы не потерять.`;
}
function saveProfile() {
  const p = state.profile;
  p.name = $("#pf-name").value.trim(); p.city = $("#pf-city").value.trim();
  p.rate = Number($("#pf-rate").value) || 15; p.email = $("#pf-email").value.trim();
  p.portfolio = $("#pf-portfolio").value.trim(); p.kwork = $("#pf-kwork").value.trim();
  p.skills = $("#pf-skills").value.trim(); p.about = $("#pf-about").value.trim();
  save(); renderJobs(); fillProfile(); toast("Профиль сохранён");
}
function exportData() {
  const blob = new Blob([JSON.stringify({ ...state, exportedAt: nowISO() }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `freelanceforge-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast("Файл с данными сохранён");
}
function importData(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const data = JSON.parse(r.result);
      if (!data || !Array.isArray(data.jobs)) throw new Error("bad");
      if (!confirm(`Заменить текущие данные? В файле: заказов ${data.jobs.length}, откликов ${(data.proposals || []).length}.`)) return;
      state = { jobs: data.jobs, proposals: data.proposals || [], profile: { ...DEFAULT_PROFILE, ...(data.profile || {}) } };
      state.jobs.forEach((j) => rescore(j));
      save(); renderAll(); toast("Данные загружены");
    } catch (e) { toast("Не удалось прочитать файл"); }
  };
  r.readAsText(file);
}

/* ---------------- UI ---------------- */
function showTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".view").forEach((v) => v.classList.toggle("hidden", v.id !== `view-${name}`));
  if (name === "profile") fillProfile();
}
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.remove("hidden");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add("hidden"), 2400);
}
function openModal(title, bodyHtml, footHtml) {
  $("#modal-title").textContent = title;
  $("#modal-body").innerHTML = bodyHtml;
  $("#modal-foot").innerHTML = footHtml || "";
  $("#modal").classList.remove("hidden");
}
function closeModal() { $("#modal").classList.add("hidden"); }

function renderAll() { renderStats(); renderJobs(); renderProposals(); fillProfile(); }

/* ---------------- события ---------------- */
$("#btn-analyze").onclick = () => {
  const text = $("#quick-text").value.trim();
  if (!text) { toast("Вставь заказ"); return; }
  addFromText(text);
};
$("#add-job-form").onsubmit = (e) => {
  e.preventDefault();
  const f = e.target;
  if (!f.title.value.trim()) return;
  addJob({ title: f.title.value.trim(), budget: f.budget.value.trim(), description: f.description.value.trim() }, false);
  f.reset(); renderJobs(); renderStats();
};
$("#modal-close").onclick = closeModal;
$("#tabs").addEventListener("click", (e) => {
  const t = e.target.closest(".tab"); if (t) showTab(t.dataset.tab);
});
$("#jobs-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const j = state.jobs.find((x) => x.id === b.dataset.id);
  if (!j) return;
  const act = b.dataset.act;
  if (act === "an") openAnalysis(j);
  if (act === "agent") copyText(proposalPrompt(j), "Задание для Freebuff скопировано — вставь в чат");
  if (act === "work") copyText(workPrompt(j), "Задание «сделать работу» скопировано — вставь в чат");
  if (act === "remind") copyText(followUpPrompt(j), "Запрос на напоминание скопирован — вставь в чат");
  if (act === "reply") openReply(j);
  if (act === "send") sendProposal(j);
  if (act === "del") deleteJob(j.id);
  if (act === "tr") toggleJobTranslate(j, b);
});
$("#jobs-list").addEventListener("change", (e) => {
  const s = e.target.closest("select[data-act='status']"); if (!s) return;
  const j = state.jobs.find((x) => x.id === s.dataset.id);
  if (j) { setStatus(j, s.value); renderJobs(); }
});
$("#proposals-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const p = state.proposals.find((x) => x.id === b.dataset.id);
  if (!p) return;
  const act = b.dataset.act;
  if (act === "send") {
    shareText(p.body);
    const job = state.jobs.find((j) => j.id === p.jobId);
    if (job) { setStatus(job, "sent"); renderJobs(); }
  }
  if (act === "handoff") openHandoff(p);
  if (act === "copy") copyText(p.body);
  if (act === "del") {
    state.proposals = state.proposals.filter((x) => x.id !== b.dataset.id);
    save(); renderProposals(); renderStats(); fillProfile();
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
$("#feed-region-filter").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-region]"); if (!b) return;
  feedRegion = b.dataset.region;
  feedLimit = 40;
  $$("#feed-region-filter button").forEach((x) => {
    const on = x.dataset.region === feedRegion;
    x.classList.toggle("btn-accent", on);
    x.classList.toggle("btn-ghost", !on);
  });
  renderFeed();
});
$("#feed-suitable").addEventListener("click", () => {
  feedSuitable = !feedSuitable;
  $("#feed-suitable").classList.toggle("btn-accent", feedSuitable);
  $("#feed-suitable").classList.toggle("btn-ghost", !feedSuitable);
  feedLimit = 40;
  renderFeed();
});
$("#feed-search").addEventListener("input", () => { feedLimit = 40; renderFeed(); });
$("#feed-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  if (b.dataset.act === "more") { feedLimit += 40; renderFeed(); return; }
  const it = feed.items.find((x) => x.id === b.dataset.id);
  if (!it) return;
  if (b.dataset.act === "tr") {
    if (it.trRu) { delete it.trRu; renderFeed(); return; }
    b.disabled = true; b.textContent = "Перевожу…";
    translateToRu(`${it.title || ""}\n\n${it.description || ""}`)
      .then((txt) => { it.trRu = txt; renderFeed(); toast("Текст переведён"); })
      .catch(() => { b.disabled = false; b.textContent = "🌐 Перевести"; toast("Не удалось перевести. Проверь интернет."); });
    return;
  }
  if (b.dataset.act === "take") {
    const existing = state.jobs.find((j) => j.url && j.url === it.url);
    if (existing) { toast("Уже в работе"); openAnalysis(existing); showTab("jobs"); return; }
    const job = addJob({ title: it.title, budget: it.budget, description: it.description, url: it.url,
      source: it.source, region: it.region || "", postedAt: it.published }, false);
    renderFeed(); renderJobs(); renderStats();
    openAnalysis(job); showTab("jobs");
    toast("Заказ в «Заказах» — проверь полный текст");
  }
  if (b.dataset.act === "agent") {
    const existing = state.jobs.find((j) => j.url && j.url === it.url);
    copyText(proposalPrompt(existing || it), "Задание для Freebuff скопировано — вставь в чат");
  }
});
$("#pf-save").onclick = saveProfile;
$("#data-export").onclick = exportData;
$("#data-import").addEventListener("change", (e) => {
  const f = e.target.files[0]; if (f) importData(f);
  e.target.value = "";
});

/* Обновление приложения: кнопка «🔄 Обновить» и проверка новой версии */
let updateAvailable = null;
async function checkUpdate(manual) {
  const btn = $("#btn-update");
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const v = await res.json();
    const seen = localStorage.getItem("ff_build_seen");
    if (seen && v.build && seen !== v.build) {
      updateAvailable = v.build;
      if (btn) { btn.classList.remove("btn-ghost"); btn.classList.add("btn-accent"); btn.textContent = "🔄 Есть обновление"; }
      if (manual) await applyUpdate(v.build);
      return;
    }
    if (!seen && v.build) localStorage.setItem("ff_build_seen", v.build);
    $("#app-ver") && ($("#app-ver").textContent = "Версия приложения: " + (v.build || "—") + (v.date ? " от " + new Date(v.date).toLocaleString("ru-RU") : ""));
    if (manual) toast("Обновлений нет — установлена последняя версия");
  } catch (e) {
    if (manual) toast("Не удалось проверить обновления. Проверь интернет.");
  }
}
async function applyUpdate(build) {
  toast("Обновляю приложение…");
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (e) { /* всё равно перезагружаем */ }
  if (build) localStorage.setItem("ff_build_seen", build);
  location.href = location.pathname + "?v=" + Date.now();
}
$("#btn-update").onclick = () => { checkUpdate(true); };

/* PWA */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js?v=10").catch(() => {}));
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
renderAll(); renderSources();
loadCatalog();
loadFeed();
checkUpdate(false);
setInterval(() => { if (document.visibilityState === "visible") checkUpdate(false); }, 30 * 60 * 1000);
