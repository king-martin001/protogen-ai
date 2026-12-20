/* PROTOGEN AI - pages.js
   Account (local profile + privacy), Apps buttons, and Search results (Tavily). */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const nav = () => window.ProtogenNav;

  /* ---------- Account: name saved in this browser only ---------- */
  const nameInput = $("profileName"), saveBtn = $("profileSave"), avatar = $("profileAvatar"), title = $("profileTitle");
  function showName(name) {
    const n = (name || "").trim();
    if (title) title.textContent = n || "Guest";
    if (avatar) avatar.textContent = (n.charAt(0) || "G").toUpperCase();
  }
  try { const n = localStorage.getItem("pg_name") || ""; if (nameInput) nameInput.value = n; showName(n); } catch { showName(""); }
  if (saveBtn && nameInput) saveBtn.addEventListener("click", () => {
    const n = nameInput.value.trim().slice(0, 40);
    try { localStorage.setItem("pg_name", n); } catch { /* ignore */ }
    showName(n);
    saveBtn.textContent = "Saved";
    setTimeout(() => { saveBtn.textContent = "Save"; }, 1600);
  });
  const wipe = $("wipeData");
  if (wipe) wipe.addEventListener("click", () => {
    if (!wipe.dataset.sure) {
      wipe.dataset.sure = "1"; wipe.textContent = "Tap again to confirm";
      setTimeout(() => { delete wipe.dataset.sure; wipe.textContent = "Delete my data in this browser"; }, 4000);
      return;
    }
    try { Object.keys(localStorage).filter(k => k.startsWith("pg_")).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
    location.reload();
  });

  /* ---------- Apps ---------- */
  const actions = {
    voice: () => nav() && nav().voice(),
    chat: () => nav() && nav().chat(),
    picture: () => { if (nav()) nav().chat(); const b = $("attachButton"); if (b) b.click(); },
    document: () => { if (nav()) nav().chat(); const b = $("docButton"); if (b) b.click(); },
    search: () => nav() && nav().go("search"),
    history: () => nav() && nav().go("account"),
    sports: () => nav() && nav().sports()
  };
  document.querySelectorAll("[data-app]").forEach(b => b.addEventListener("click", () => { const f = actions[b.dataset.app]; if (f) f(); }));

  /* ---------- Search results ---------- */
  const out = $("searchResults");
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function showMessage(text) { out.replaceChildren(make("p", "note", text)); }

  function showResults(q, results) {
    out.replaceChildren();
    const bar = make("div", "results-bar");
    bar.append(make("strong", "", results.length ? "Results for “" + q + "”" : "No results found."));
    const ask = make("button", "pill solid", "Ask Protogen");
    ask.type = "button";
    ask.addEventListener("click", () => { if (nav()) nav().chat(); if (typeof answerQuestion === "function") answerQuestion(q); });
    const clear = make("button", "pill", "Clear");
    clear.type = "button";
    clear.addEventListener("click", () => { out.replaceChildren(); const i = $("searchInput"); if (i) { i.value = ""; i.focus(); } });
    bar.append(ask, clear);
    out.append(bar);
    results.forEach(r => {
      if (!/^https?:\/\//i.test(r.url || "")) return;
      let host = r.url;
      try { host = new URL(r.url).hostname.replace(/^www\./, ""); } catch { /* keep url */ }
      const card = make("div", "panel result-card");
      const a = make("a", "result-title", r.title || host);
      a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer";
      card.append(a, make("span", "host", host));
      if (r.snippet) card.append(make("p", "note", r.snippet));
      out.append(card);
    });
  }

  async function run(q) {
    if (!out) return;
    showMessage("Searching…");
    try {
      const res = await fetch("/api/search?q=" + encodeURIComponent(q), { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Search failed.");
      showResults(q, Array.isArray(data.results) ? data.results : []);
    } catch (err) { showMessage(err.message || "Search failed."); }
  }
  window.ProtogenSearch = Object.freeze({ run });
})();