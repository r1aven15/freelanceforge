/* FreelanceForge — интерфейс: карточки, модалки, профиль, события. */
"use strict";

/* ---------------- действия с заказами ---------------- */
function addJob(data, open) {
  const job = {
    id: uid(), title: data.title, description: data.description || "",
    budget: data.budget || "", url: data.url || "", source: data.source || "вручную",
    region: data.region || "", postedAt: data.postedAt || "", createdAt: nowISO(), status: "new", notes: "", history: [],
  };
  rescore(job);
  state.jobs.unshift(job);
  save(); renderJobs(); renderStats();
  if (open) openAnalysis(job);
  return job;
}

function addFromText(text) {
  const lines = text.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  const title = (lines[0] || "Заказ").slice(0, 120);
  const m = text.match(/(\$|€|₽|₴|usd|eur|руб|rub|грн|uah)\s?\d[\d\s.,]*|\d[\d\s.,]*\s?(\$|€|₽|₴|usd|eur|руб|rub|грн|uah)/i);
  const budget = m ? m[0].replace(/\s+/g, " ").trim() : "";
  const job = addJob({ title, budget, description: text }, false);
  $("#quick-text").value = "";
  toast("Заказ добавлен и оценён");
  openAnalysis(job);
}

function deleteJob(id) {
  if (!confirm("Удалить заказ?")) return;
  state.jobs = state.jobs.filter((j) => j.id !== id);
  state.proposals = state.proposals.filter((p) => p.jobId !== id);
  save(); renderJobs(); renderProposals(); renderStats();
}

function setStatus(job, st) {
  if (job.status === st) return;
  job.status = st;
  if (st === "sent") job.sentAt = nowISO();
  job.history = job.history || [];
  job.history.push({ ts: nowISO(), text: "Статус: " + statusLabel(st) });
  save(); renderJobs(); renderStats();
}

function saveProposal(job, body) {
  state.proposals.unshift({
    id: uid(), jobId: job ? job.id : null, title: job ? job.title : "Заказ",
    price: job ? estimate(job).price : "—", body, createdAt: nowISO(),
  });
  if (job && job.status === "new") setStatus(job, "ready");
  save(); renderProposals(); renderStats();
  toast("Отклик сохранён");
}

function sendProposal(job) {
  const p = state.proposals.find((x) => x.jobId === job.id);
  const text = p ? p.body : generateProposal(job);
  shareText(text);
  if (["new", "ready"].includes(job.status)) setStatus(job, "sent");
  else { job.sentAt = nowISO(); save(); }
  renderJobs();
}

/* ---------------- модалки ---------------- */
function openAnalysis(job) {
  const d = job.scoreDetail || scoreJob(job);
  const a = estimate(job);
  rescore(job);
  const tmpl = generateProposal(job);
  const needTr = isForeign(job) || !isRu(`${job.title || ""} ${job.description || ""}`);
  const shortDesc = (job.description || "").trim().length < 180;
  const flagsHtml = [
    ...d.cats.map((c) => `<span class="chip chip-cat">${esc(c)}</span>`),
    ...d.stops.map((s) => `<span class="chip chip-flag">⛔ ${esc(s)}</span>`),
    ...d.flags.map((f) => `<span class="chip chip-flag">⚠ ${esc(f)}</span>`),
  ].join("");
  openModal(`Анализ: ${job.title.slice(0, 60)}`, `
    <div class="card-meta">Рейтинг: <b>${d.score}/100</b> · ${verdictRu(d.verdict)}
      ${job.source ? ` · ${esc(job.source)}` : ""}${job.url ? ` · <a href="${esc(job.url)}" target="_blank" rel="noopener" style="color:var(--accent)">открыть заказ</a>` : ""}</div>
    ${isForeign(job) ? `<p class="muted" style="border-left:3px solid #f5a623;padding-left:8px">🌍 ${esc(FOREIGN_NOTE)}</p>` : ""}
    ${flagsHtml ? `<div class="chips">${flagsHtml}</div>` : ""}
    <p><b>Бюджет:</b> ${esc(budgetLine(job))}<br><b>Моя цена:</b> ${esc(a.price)} &nbsp;·&nbsp; <b>Срок:</b> ${esc(a.timeline)}</p>
    ${a.risks.length ? `<p><b>Риски:</b> ${a.risks.map(esc).join(", ")}</p>` : ""}
    <p><b>Уточнить у клиента:</b></p>
    <ul>${a.questions.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>
    <p style="margin-top:12px"><b>Полный текст заказа:</b> ${needTr ? `<button class="btn btn-ghost btn-sm" id="an-translate">🌐 Перевести на русский</button>` : ""}</p>
    <div class="proposal-body" style="max-height:260px;overflow:auto">${esc(job.description || "Описание не указано.")}</div>
    ${needTr ? `<div class="proposal-body hidden" id="an-tr" style="margin-top:6px;border-left:3px solid var(--accent);padding-left:8px"></div>` : ""}
    ${shortDesc ? `
      <p style="margin-top:12px"><b>Текст на площадке короткий.</b> Открой заказ по ссылке, скопируй описание целиком и вставь сюда — так ИИ точнее разберёт задачу:</p>
      <textarea id="an-fulltext" class="search" style="width:100%;min-height:90px;resize:vertical" placeholder="Вставь сюда полный текст заказа с площадки…"></textarea>
      <button class="btn btn-ghost btn-sm" id="an-fullsave" style="margin-top:6px">Сохранить полный текст</button>` : ""}
    <p style="margin-top:12px"><b>Заметка по заказу:</b></p>
    <textarea id="an-notes" class="search" style="width:100%;min-height:60px;resize:vertical" placeholder="Логин на площадке, что обещал клиенту, сроки…">${esc(job.notes || "")}</textarea>
    <button class="btn btn-ghost btn-sm" id="an-notessave" style="margin-top:6px">Сохранить заметку</button>
    <p style="margin-top:12px"><b>Шаблон отклика:</b></p>
    <div class="proposal-body">${esc(tmpl)}</div>
  `, `<button class="btn btn-accent" id="an-agent">📋 Задание Freebuff (отклик)</button>
      <button class="btn btn-ghost" id="an-work">🚀 Задание Freebuff (сделать)</button>
      <button class="btn btn-ghost" id="an-tmpl">✍ Сохранить шаблон</button>`);

  $("#an-agent").onclick = () => copyText(proposalPrompt(job), "Задание для Freebuff скопировано — вставь в чат");
  $("#an-work").onclick = () => copyText(workPrompt(job), "Задание «сделать работу» скопировано — вставь в чат");
  $("#an-tmpl").onclick = () => { saveProposal(job, tmpl); closeModal(); showTab("proposals"); };
  $("#an-notessave").onclick = () => {
    job.notes = $("#an-notes").value.trim(); save(); renderJobs();
    toast("Заметка сохранена");
  };
  const trBtn = $("#an-translate");
  if (trBtn) trBtn.onclick = async () => {
    const out = $("#an-tr");
    if (job.trRu) {
      job.trRu = ""; out.classList.add("hidden"); out.textContent = "";
      trBtn.textContent = "🌐 Перевести на русский";
      save();
      return;
    }
    trBtn.disabled = true; trBtn.textContent = "Перевожу…";
    try {
      const txt = `${job.title ? job.title + "\n\n" : ""}${job.description || ""}`;
      job.trRu = await translateToRu(txt);
      save();
      out.textContent = job.trRu; out.classList.remove("hidden");
      trBtn.textContent = "🌐 Скрыть перевод";
    } catch (err) {
      trBtn.textContent = "🌐 Перевести на русский";
      toast("Не удалось перевести. Проверь интернет.");
    }
    trBtn.disabled = false;
  };
  const fullSave = $("#an-fullsave");
  if (fullSave) fullSave.onclick = () => {
    const txt = $("#an-fulltext").value.trim();
    if (txt.length < 20) { toast("Вставь текст заказа"); return; }
    job.description = txt; rescore(job);
    job.history = job.history || [];
    job.history.push({ ts: nowISO(), text: "Добавлен полный текст заказа" });
    save(); renderJobs(); renderStats();
    openAnalysis(job);
    toast("Полный текст сохранён, оценка обновлена");
  };
}

function openReply(job) {
  openModal("Вставить ответ ИИ / текст отклика", `
    <p class="muted">Вставь сюда готовый отклик от ИИ или свой текст — он сохранится и попадёт в «Отклики».</p>
    <textarea id="agent-reply" class="search" style="width:100%;min-height:180px;resize:vertical"
      placeholder="Готовый отклик…"></textarea>
  `, `<button class="btn btn-accent" id="reply-save">Сохранить отклик</button>`);
  $("#reply-save").onclick = () => {
    const body = $("#agent-reply").value.trim();
    if (!body) { toast("Пусто"); return; }
    saveProposal(job, body); closeModal(); showTab("proposals");
  };
}

function openHandoff(p) {
  const job = state.jobs.find((j) => j.id === p.jobId);
  openModal("Сдать работу", `
    <p class="muted">Что сделано и ссылка на результат — уйдёт клиенту.</p>
    <textarea id="ho-text" class="search" style="width:100%;min-height:130px;resize:vertical"
      placeholder="Готово: …\nСсылка: …"></textarea>
  `, `<button class="btn btn-accent" id="ho-send">📤 Отправить клиенту</button>`);
  $("#ho-send").onclick = () => {
    const t = $("#ho-text").value.trim() || "Работа готова, отправляю результат.";
    shareText(`Здравствуйте! Работа по «${p.title}» готова.\n\n${t}`);
    if (job && ["won", "ready", "new"].includes(job.status)) setStatus(job, "done");
  };
}

/* ---------------- буфер/поделиться ---------------- */
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg || "Скопировано"); }
  catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); toast(msg || "Скопировано"); }
    catch (e2) { toast("Не удалось скопировать"); }
    ta.remove();
  }
}
async function shareText(text) {
  if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { /* отмена */ } }
  copyText(text, "Скопировано — вставь клиенту");
}
