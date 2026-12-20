/* PROTOGEN AI - history.js
   Saves your conversations in THIS browser (localStorage) and lists them on the Account page.
   Nothing is sent to the server. Pictures are not saved, only the text. */
(function () {
  "use strict";
  const KEY = "pg_history_v1", MAX_CHATS = 30;
  const $ = id => document.getElementById(id);
  const convo = $("conversation"), account = $("view-account");
  if (!convo) return;

  let currentId = null, restoring = false;
  const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; } };
  const store = list => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_CHATS))); } catch { /* storage full or blocked */ } };

  function collect() {
    const msgs = [];
    for (const el of convo.children) {
      if (el.classList.contains("user")) {
        let t = "";
        el.childNodes.forEach(n => { if (n.nodeType === 3) t += n.textContent; });
        t = t.trim();
        if (t) msgs.push({ role: "user", content: t.slice(0, 4000) });
      } else if (el.classList.contains("bot") && el.dataset.rawAnswer) {
        const m = { role: "assistant", content: el.dataset.rawAnswer.slice(0, 12000) };
        const box = el.nextElementSibling && el.nextElementSibling.classList.contains("sources") ? el.nextElementSibling : null;
        const src = [...(box ? box.querySelectorAll("a.source-card") : [])].slice(0, 4).map(a => ({
          url: a.href, title: ((a.querySelector("strong") || {}).textContent || a.href).slice(0, 200)
        }));
        if (src.length) m.sources = src;
        msgs.push(m);
      }
    }
    return msgs.slice(-60);
  }

  function save() {
    if (restoring) return;
    const messages = collect();
    if (!messages.length) return;
    if (!currentId) currentId = "c" + Date.now().toString(36);
    const first = messages.find(m => m.role === "user");
    const entry = { id: currentId, title: (first ? first.content : "Chat").replace(/\s+/g, " ").slice(0, 48), updated: Date.now(), messages };
    store([entry, ...load().filter(c => c.id !== currentId)]);
    renderList();
  }

  const origFinish = window.finishAnswer;
  if (typeof origFinish === "function") {
    window.finishAnswer = function () { const r = origFinish.apply(this, arguments); try { save(); } catch { /* ignore */ } return r; };
  }
  const origReset = window.protogenResetChat;
  window.protogenResetChat = function () { currentId = null; return typeof origReset === "function" ? origReset.apply(this, arguments) : undefined; };

  function restore(id) {
    const chat = load().find(c => c.id === id);
    if (!chat) return;
    restoring = true;
    try {
      if (typeof origReset === "function") origReset();
      currentId = chat.id;
      for (const m of chat.messages) {
        const el = document.createElement("div");
        if (m.role === "user") {
          el.className = "message user"; el.textContent = m.content; convo.append(el);
        } else {
          el.className = "message bot"; el.textContent = m.content;
          el.dataset.rawAnswer = m.content;
          el.dataset.completeAnswer = typeof prepareSpeech === "function" ? prepareSpeech(m.content) : m.content;
          convo.append(el);
          if (m.sources && typeof renderSources === "function") renderSources(el, m.sources);
          if (window.finishAnswer) window.finishAnswer(el);
        }
      }
      try { chatHistory = chat.messages.slice(-16).map(m => ({ role: m.role, content: m.content })); } catch { /* ignore */ }
    } finally { restoring = false; }
    if (window.ProtogenNav) window.ProtogenNav.chat();
    convo.scrollTop = convo.scrollHeight;
  }

  /* ---------- list on the Account page ---------- */
  let listEl = null;
  function renderList() {
    if (!listEl) return;
    const chats = load();
    listEl.replaceChildren();
    if (!chats.length) { const p = document.createElement("p"); p.className = "note"; p.textContent = "No saved chats yet."; listEl.append(p); return; }
    chats.forEach(c => {
      const row = document.createElement("div"); row.className = "history-row";
      const open = document.createElement("button");
      open.type = "button"; open.className = "history-open";
      const t = document.createElement("strong"); t.textContent = c.title || "Chat";
      const d = document.createElement("small"); d.textContent = new Date(c.updated).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
      open.append(t, d);
      open.addEventListener("click", () => restore(c.id));
      const del = document.createElement("button");
      del.type = "button"; del.className = "history-del"; del.textContent = "×"; del.setAttribute("aria-label", "Delete this chat");
      del.addEventListener("click", () => { store(load().filter(x => x.id !== c.id)); if (currentId === c.id) currentId = null; renderList(); });
      row.append(open, del);
      listEl.append(row);
    });
  }

  if (account) {
    const panel = document.createElement("div");
    panel.className = "panel history-panel";
    const h = document.createElement("h3"); h.textContent = "Chat history";
    const note = document.createElement("p"); note.className = "note"; note.textContent = "Saved only in this browser. Tap a chat to continue it.";
    listEl = document.createElement("div"); listEl.className = "history-list";
    const clear = document.createElement("button");
    clear.type = "button"; clear.className = "pill"; clear.textContent = "Delete all history";
    clear.addEventListener("click", () => {
      if (clear.dataset.sure) { store([]); delete clear.dataset.sure; clear.textContent = "Delete all history"; renderList(); return; }
      clear.dataset.sure = "1"; clear.textContent = "Tap again to confirm";
      setTimeout(() => { delete clear.dataset.sure; clear.textContent = "Delete all history"; }, 4000);
    });
    panel.append(h, note, listEl, clear);
    account.append(panel);
    renderList();
  }
  window.ProtogenHistory = Object.freeze({ save, restore, list: load });
})();