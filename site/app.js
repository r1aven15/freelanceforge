/* FreelanceForge — ядро (без ключей и сервера): правила, оценка, отклик, задания ИИ. */
"use strict";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const nowISO = () => new Date().toISOString();
const DAY = 86400000;

/* ---------------- хранилище ---------------- */
const LS_STATE = "ff_work_v2";
const LS_OLD = "ff_work_v1";
const DEFAULT_PROFILE = {
  name: "Владимир",
  city: "Красноярск",
  rate: 15,
  email: "vsend15@mail.ru",
  portfolio: "https://r1aven15.github.io/portfolio/",
  kwork: "",
  skills: "сайты и лендинги, Telegram-боты, парсинг, автоматизация, тексты, таблицы, Excel",
  about: "Самоучка, программирую с детства. Не профи, но хорошо разбираюсь в компьютерах и понимаю бизнес. Готов к любым задачам.",
};
let state = { jobs: [], proposals: [], profile: { ...DEFAULT_PROFILE } };

const STATUSES = {
  new: "Новый", ready: "Отклик готов", sent: "Отправлен", replied: "Ждём ответ",
  won: "Заказ мой", done: "Сделано", paid: "Оплачено", lost: "Отказ",
};
const statusLabel = (s) => STATUSES[s] || s || "Новый";
const isOpen = (j) => !["paid", "lost"].includes(j.status);
const isWaiting = (j) => ["sent", "replied"].includes(j.status);
const needsReminder = (j) => isWaiting(j) && j.sentAt && (Date.now() - new Date(j.sentAt).getTime()) > 2 * DAY;

function load() {
  try {
    const raw = localStorage.getItem(LS_STATE);
    if (raw) state = JSON.parse(raw);
    else {
      const old = localStorage.getItem(LS_OLD);
      if (old) {
        const o = JSON.parse(old);
        state.jobs = (o.jobs || []).map((j) => ({
          id: j.id || uid(), title: j.title || "Заказ", description: j.description || "",
          budget: j.budget || "", url: j.url || "", source: j.source || "", createdAt: j.createdAt || nowISO(),
        }));
        state.proposals = o.proposals || [];
      }
    }
  } catch (e) { /* ignore */ }
  state.jobs = state.jobs || [];
  state.proposals = state.proposals || [];
  state.profile = { ...DEFAULT_PROFILE, ...(state.profile || {}) };
  state.jobs.forEach((j) => rescore(j));
}
function save() { try { localStorage.setItem(LS_STATE, JSON.stringify(state)); } catch (e) { toast("Не удалось сохранить"); } }
function rescore(j) { j.scoreDetail = scoreJob(j); j.score = j.scoreDetail.score; j.verdict = j.scoreDetail.verdict; }

/* ---------------- правила: стоп-темы, тематики, валюта ---------------- */
const RATES = { USD: 1, EUR: 1.08, GBP: 1.27, RUB: 0.011, UAH: 0.024, KZT: 0.002, BYN: 0.30, INR: 0.012, PLN: 0.25, CZK: 0.043, CAD: 0.73, AUD: 0.66 };
const STOP = [
  ["видео, монтаж, озвучка", ["видеомонтаж", "видео монтаж", "монтаж видео", "видеоролик", "видео для", "снять видео", "reels", "тикток", "tiktok", "shorts", "ютуб", "youtube", "озвучк", "диктор", "субтитр", "нарезчик", "twitch", "видеомонтажёр", "видеомонтажер", "рілсмейкер", "монтажер", "монтажёр", "аниматор", "аніматор", "adobe animate", "motion designer", "моушн", "съёмк", "съемк"]],
  ["реклама и таргетинг", ["таргет", "meta ads", "facebook ads", "google ads", "директ-менеджер", "директ менеджер", "директолог", "рекламн", "smm", "продвижен", "привлечение трафика", "лидогенерат", "лидогенерац", "контекстная реклама", "adwords"]],
  ["1С, бухгалтерия, юристы", ["1с", "бухгалтер", "налогов", "юридич", "юрист", "кадров", "отчетност", "отчётност", "аудит приказа", "флп ", "фоп ", "нотариус", "наследственн", "пожарной сигнализац", "строительн", "подписать раздел", "опрос", "иллюстратор", "мебел", "шкаф", "кроват", "металлическ", "теплового насос", "evco"]],
  ["офлайн или личное присутствие", ["одесс", "гафер", "студийного света", "в офисе", "наш офис", "офлайн", "личное присутствие", "с проживанием", "бортів", "борта човна"]],
  ["серая зона (отзывы, накрутка, ссылки)", ["отзыв на гугл", "гугл-отзыв", "гугл отзыв", "отзывы на гугл", "накрутк", "крауд", "посилання", "проставить ссылки", "размещение 20", "размещение ссылок", "написание отзывов", "отзывы для", "репутац", "відгук", "управління репутацією"]],
  ["менеджеры, продюсеры, HR", ["менеджер по", "продюсер", "рекрутер", "кадровую стратег", "менеджер по общению", "продюсера", "креативного партнера"]],
  ["чертежи, CAD и 3D", ["autocad", "solidworks", "компас-3d", "3d-моделирован", "3d моделирован", "3d-модели", "чертеж", "чертёж", "силового набора", "фотокниг"]],
];
const CATS = [
  ["сайты и лендинги", ["лендинг", "landing", "сайт", "website", "веб", "wordpress", "woocommerce", "tilda", "тильда", "верстк", "html", "css", "webflow", "shopify", "frontend", "react", "vue", "joomla", "opencart", "интернет-магазин", "веб-сайт"]],
  ["боты и Telegram", ["бот", "telegram", "телеграм", "bot", "чат-бот", "чатбот", "whatsapp", "mini app", "mini-app", "мини-приложен"]],
  ["автоматизация, парсинг, таблицы", ["автоматизац", "automation", "парсинг", "парсер", "scraping", "parser", "скрипт", "script", "n8n", "zapier", "make.com", "интеграц", "інтеграц", "integration", "api", "выгрузк", "excel", "google sheets", "таблиц", "дашборд", "dashboard", "свести", "no-code", "nocode", "платформ", "данные", "даних"]],
  ["тексты, SEO, документы", ["текст", "копирайт", "copywriting", "seo", "статья", "статт", "article", "контент", "content", "редакт", "документ", "презентац", "presentation", "описание товар"]],
  ["дизайн и логотипы", ["дизайн", "design", "figma", "логотип", "logo", "брендинг", "баннер", "banner", "ui/ux"]],
  ["ИИ и нейросети", ["ии-агент", "ai-агент", "нейросет", "gpt", "chatgpt", "llm", "искусственн", "ai ", "штучний інтелект", "искусственный интеллект"]],
];
const KW = {
  python: 8, fastapi: 9, django: 6, flask: 5, javascript: 6, typescript: 6, react: 7,
  vue: 6, node: 6, html: 4, css: 4, "верстк": 5, landing: 6, "лендинг": 6, "сайт": 4, web: 4,
  telegram: 8, "телеграм": 8, "бот": 6, bot: 6, automation: 8, "автоматизац": 8,
  scraping: 8, "парсинг": 8, parser: 6, excel: 6, "таблиц": 4, "sheets": 5,
  data: 5, "аналитик": 6, ai: 6, gpt: 5, chatgpt: 5, llm: 6,
  api: 5, "интеграц": 5, design: 5, "дизайн": 5, figma: 5, ui: 4, ux: 4,
  seo: 5, copywriting: 5, "копирайт": 5, "текст": 4, presentation: 4, "презентац": 4,
  pdf: 3, docx: 3, word: 3, script: 4, "скрипт": 4,
};
const FLAGS = ["бесплатн", "тестовое", "портфолио", "доля в проект", "equity",
  "за отзыв", "без оплаты", "free test", "unpaid", "no budget", "бюджет обсуждается"];
const BOUND = "[^a-zа-яё0-9]";
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function wordHit(text, w) {
  if (w.length <= 4 && /^[a-zа-яё0-9]/i.test(w)) {
    let pat = `(^|${BOUND})${escRe(w)}`;
    if (w.length <= 3 && w !== "бот" && w !== "веб") pat += `(${BOUND}|$)`;
    return new RegExp(pat, "i").test(text);
  }
  return text.includes(w);
}
const anyWord = (text, words) => words.some((w) => wordHit(text, w));
const stopHits = (text) => STOP.filter(([, words]) => anyWord(text, words)).map(([label]) => label);
const detectCats = (text) => CATS.filter(([, words]) => anyWord(text, words)).map(([label]) => label);

function parseBudget(s) {
  const raw = String(s == null ? "" : s).trim();
  if (!raw) return null;
  const found = raw.match(/\d[\d\s\u00a0.,]*/g) || [];
  const vals = [];
  for (let n of found) {
    n = n.replace(/\u00a0/g, " ").trim().replace(/[.,]+$/, "");
    if (/^\d{1,3}([ .,]\d{3})+$/.test(n)) n = n.replace(/[ .,]/g, "");
    else if (n.includes(",") && !n.includes(".")) n = n.replace(",", ".");
    const v = parseFloat(n);
    if (!isNaN(v)) vals.push(v);
  }
  if (!vals.length) return null;
  const amount = Math.max(...vals);
  const low = raw.toLowerCase();
  const curs = [["UAH", /грн|uah|₴/], ["RUB", /руб|rub|₽/], ["USD", /usd|\$|долл/], ["EUR", /eur|€|евро/],
    ["GBP", /gbp|£|фунт/], ["KZT", /kzt|₸|тенге/], ["BYN", /byn/], ["INR", /inr|₹/], ["PLN", /pln|zł|zl(?=\s|$)/], ["CZK", /czk|kč/], ["CAD", /cad|c\$/], ["AUD", /aud|a\$/]];
  let cur = "USD";
  for (const [c, re] of curs) if (re.test(low)) { cur = c; break; }
  const usd = amount * (RATES[cur] || 1);
  return { amount, currency: cur, usd: Math.round(usd * 100) / 100 };
}
const fmtUsd = (v) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
function budgetLine(job) {
  const b = parseBudget(job.budget) || parseBudget((job.description || "").slice(0, 1200));
  if (!job.budget && !b) return "бюджет не указан";
  if (!b) return job.budget;
  return `${job.budget || b.amount + " " + b.currency} (≈ $${fmtUsd(b.usd)})`;
}

/* ---------------- оценка ---------------- */
function scoreJob(job) {
  const text = `${job.title || ""} ${job.description || ""} ${job.budget || ""}`.toLowerCase();
  const stops = stopHits(text);
  const cats = detectCats(text);
  let pts = 50;
  const hits = [];
  for (const [k, w] of Object.entries(KW)) if (wordHit(text, k)) { pts += w; hits.push(k); }
  if (cats.length) pts += 8;
  pts = Math.min(pts, 95);
  const b = parseBudget(job.budget) || parseBudget((job.description || "").slice(0, 1200));
  const minUsd = 30;
  if (!b) pts -= 3;
  else if (b.usd >= minUsd * 3) pts += 10;
  else if (b.usd >= minUsd) pts += 4;
  else pts -= 15;
  const flags = FLAGS.filter((f) => text.includes(f));
  pts -= flags.length * 15;
  if (stops.length) pts = Math.min(pts, 25);
  pts = Math.max(5, Math.min(99, Math.round(pts)));
  const verdict = stops.length ? "stop" : pts >= 70 ? "hot" : pts >= 45 ? "ok" : "low";
  return { score: pts, verdict, hits: [...new Set(hits)].slice(0, 8), flags, stops, cats, budget: b };
}

function estimate(job) {
  const t = `${job.title || ""} ${job.description || ""}`.toLowerCase();
  const p = state.profile;
  const b = parseBudget(job.budget) || parseBudget((job.description || "").slice(0, 1200));
  const isWeb = anyWord(t, ["лендинг", "landing", "сайт", "web", "website", "веб", "wordpress", "tilda"]);
  const isBot = anyWord(t, ["бот", "telegram", "телеграм", "bot", "whatsapp"]);
  const isParse = anyWord(t, ["парсинг", "парсер", "scraping", "автоматизац", "automation", "excel", "таблиц"]);
  const isAI = anyWord(t, ["ai", "gpt", "ии", "llm", "chatgpt", "нейросет"]);
  const isDesign = anyWord(t, ["дизайн", "design", "figma", "логотип", "logo"]);
  const isTexts = anyWord(t, ["текст", "статья", "seo", "копирайт", "copywriting"]);

  let price;
  if (b) {
    const cheapUsd = (Number(p.rate) || 15) * 2.5;
    const cheap = cheapUsd / (RATES[b.currency] || 1);
    const high = Math.max(b.amount * 0.95, cheap);
    const low = Math.min(Math.max(b.amount * 0.7, cheap), high);
    price = low >= high ? `от ${Math.round(low)} ${b.currency}` : `${Math.round(low)}–${Math.round(high)} ${b.currency}`;
  } else {
    let base = 80;
    if (isWeb) base = 300;
    if (isBot) base = 200;
    if (isParse) base = 150;
    if (isAI) base = 400;
    if (isDesign) base = 120;
    if (isTexts) base = 80;
    price = `от ${base} USD (оценка)`;
  }
  let days = 5;
  if (anyWord(t, ["срочно", "asap"])) days = 2;
  if (isAI || anyWord(t, ["интеграц"])) days = Math.max(days, 10);
  if (isWeb) days = Math.max(days, 7);
  const timeline = `${Math.max(2, days - 2)}–${days + 3} дней`;

  const flags = FLAGS.filter((f) => t.includes(f));
  const risks = [...new Set([...flags, ...stopHits(t).map((s) => "стоп-тема: " + s)])];
  if (!b) risks.push("бюджет не указан");
  if (anyWord(t, ["срочно", "asap"])) risks.push("сжатые сроки");
  if (anyWord(t, ["дёшево", "дешево", "cheap"])) risks.push("просят дёшево");

  const q = [];
  if (isDesign) q.push("Есть ли макет в Figma или примеры, что нравится?");
  if (isBot) q.push("Какая платформа и нужна ли оплата в боте?");
  if (isParse) q.push("Какие сайты и как часто собирать данные?");
  if (isAI) q.push("Есть ли база знаний и какой объём запросов?");
  if (isWeb) q.push("Есть ли тексты, дизайн и хостинг для сайта?");
  q.push("Какие критерии готовности и какой срок?");
  return { price, timeline, risks, questions: q.slice(0, 4), budget: b };
}

/* ---------------- отклик ---------------- */
const isRu = (t) => /[а-яёіїєґ]/i.test(t || "");
function generateProposal(job) {
  const p = state.profile;
  const ru = isRu(`${job.title} ${job.description}`);
  const a = estimate(job);
  const links = [p.portfolio && `Портфолио: ${p.portfolio}`, p.kwork && `Kwork: ${p.kwork}`].filter(Boolean).join("\n");
  const sig = `${p.name}${p.city ? ", " + p.city : ""}${p.email ? "\n" + p.email : ""}`;
  if (ru) {
    return `Здравствуйте! Готов взяться за «${job.title}».

Как сделаю:
1) Уточню детали и критерии готовности, зафиксируем объём и цену.
2) Сделаю первую версию и покажу — правки по ходу.
3) Сдам с короткой инструкцией.

Цена: ${a.price}. Срок: ${a.timeline}.
${links ? links + "\n" : ""}
Подскажите, какой результат для вас главный в первую очередь?

${sig}`;
  }
  return `Hi! I can take "${job.title}".

How I'll deliver:
1) Confirm the details and acceptance criteria; agree on scope and price.
2) Build a first working version and share it for review.
3) Refine and hand off with a short guide.

Price: ${a.price}. Timeline: ${a.timeline}.
${links ? links + "\n" : ""}
What is the most important outcome for you?

${p.name}${p.city ? ", " + p.city : ""}${p.email ? "\n" + p.email : ""}`;
}

/* ---------------- русские и зарубежные площадки ---------------- */
const RU_SOURCES = ["Freelancehunt", "Freelance.ua", "Kwork", "FL.ru"];
const FOREIGN_SOURCES = ["Freelancer", "Upwork"];
const FOREIGN_NOTE = "Зарубежная площадка: переписка на английском, а деньги вывести сложнее — комиссия площадки и платёжные системы вроде Payoneer или PayPal. Учитывай это в цене и сроке.";
function isForeign(job) {
  if (!job) return false;
  if (job.region === "foreign") return true;
  if (job.region === "ru") return false;
  const s = String(job.source || "").toLowerCase();
  if (!s) return false;
  if (RU_SOURCES.some((x) => s.includes(x.toLowerCase()))) return false;
  return FOREIGN_SOURCES.some((x) => s.includes(x.toLowerCase()));
}

/* ---------------- перевод зарубежных заказов на русский ---------------- */
const trCache = {};
async function trRequest(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}
async function translateChunk(text) {
  try {
    const data = await trRequest("https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=" + encodeURIComponent(text));
    const out = (data[0] || []).map((x) => x[0] || "").join("");
    if (out.trim()) return out;
    throw new Error("empty");
  } catch (e) {
    const data = await trRequest("https://api.mymemory.translated.net/get?langpair=en|ru&q=" + encodeURIComponent(text.slice(0, 500)));
    const out = data && data.responseData && data.responseData.translatedText;
    if (!out) throw e;
    return out;
  }
}
async function translateToRu(text) {
  const src = String(text || "").trim();
  if (!src) return "";
  const key = src.slice(0, 1500);
  if (trCache[key]) return trCache[key];
  const chunks = [];
  let rest = src;
  while (rest.length > 1500) {
    let cut = rest.lastIndexOf("\n", 1500);
    if (cut < 600) cut = rest.lastIndexOf(" ", 1500);
    if (cut < 600) cut = 1500;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) chunks.push(rest);
  const parts = [];
  for (const c of chunks) parts.push(await translateChunk(c));
  const out = parts.join("").replace(/\n{3,}/g, "\n\n").trim();
  trCache[key] = out;
  return out;
}

/* ---------------- задания для ИИ-исполнителя (Freebuff) ---------------- */
function taskHeader(job) {
  const p = state.profile;
  const b = parseBudget(job.budget) || parseBudget((job.description || "").slice(0, 1200));
  const budget = job.budget ? `${job.budget}${b ? ` (≈ $${fmtUsd(b.usd)})` : ""}` : (b ? `${b.amount} ${b.currency} (≈ $${fmtUsd(b.usd)})` : "не указан");
  return `Заказ с фриланс-площадки${job.source ? " «" + job.source + "»" : ""}.
Ссылка: ${job.url || "—"}
Заголовок: ${job.title}
Бюджет: ${budget}
Опубликован: ${job.postedAt || job.createdAt || "—"}${isForeign(job) ? "\nПлощадка: зарубежная (английский язык, вывод денег сложнее: комиссия и Payoneer/PayPal)" : ""}

Описание заказа (полный текст):
${(job.description || "—").trim()}

Исполнитель: ${p.name}, ${p.city}. ${p.about}
Навыки: ${p.skills}
Портфолио: ${p.portfolio}${p.kwork ? "\nKwork: " + p.kwork : ""}
Ставка: ${p.rate} $/час`;
}

function proposalPrompt(job) {
  return `${taskHeader(job)}

Что нужно от тебя:
1. Коротко разбери заказ: подходит ли он, какие риски, что уточнить у клиента.
2. Напиши готовый отклик клиенту на языке заказа. Требования: 5–8 строк, без воды и лести; первая строка — по сути задачи; затем 2–3 пункта «как сделаю»; цена и срок; один вопрос клиенту; ссылка на портфолио. Не выдумывай опыт и кейсы, которых нет.
3. Отдельным блоком дай 3 вопроса клиенту, если данных мало.

Отклик должен быть готов к копированию и отправке.`;
}

function workPrompt(job) {
  return `${taskHeader(job)}

Клиент согласился, заказ мой. Сделай работу полностью и подготовь сдачу:
1. Разбери задачу и риски, если данных не хватает — напиши, что уточнить.
2. Сделай результат целиком: код, сайт, бот, парсер, текст, таблица, документ — что нужно по заказу.
3. Проверь результат по критериям задачи.
4. Дай: готовые файлы (или ссылку), короткую инструкцию для клиента и готовый текст сообщения при сдаче.`;
}

function followUpPrompt(job) {
  return `Заказ: «${job.title}» (${job.url || "ссылка не указана"}).\nЯ отправил отклик ${job.sentAt ? new Date(job.sentAt).toLocaleDateString("ru-RU") : "ранее"}, ответа пока нет.\nНапиши короткое вежливое напоминание клиенту (2–4 строки) на языке заказа: напомни о себе, задай один полезный вопрос по задаче, без давления. Подпиши: ${state.profile.name}.`;
}
