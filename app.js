/* PROTOGEN AI — navigation, pages, status and the particle orb (loads after script.js) */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  const assistant = $("assistant"), dialog = $("utilityDialog"), menu = document.querySelector(".menu-container");
  const root = document.documentElement;
  const pages = ["search", "apps", "account", "settings", "about"];
  // Two main screens: Voice ("listening", the default) and Text ("chat").
  const screenFor = { voice: "listening", chat: "chat" };
  let lastMain = "voice";
  let status = null;

  // The composer is shown by CSS in the chat screen only.
  window.hideComposer = () => {};
  window.showComposer = () => { $("question").focus({ preventScroll: true }); };
  $("composer").hidden = false;

  /* ---------- Server status ---------- */
  async function getStatus() {
    try { status = await (await fetch("/api/status", { cache: "no-store" })).json(); }
    catch { status = null; }
    const ok = !!(status && status.online);
    $("onlineText").textContent = ok ? "Online" : "Offline";
    $("onlineDot").classList.toggle("off", !ok);
    $("onlineText").parentElement.parentElement.classList.toggle("off", !ok);
    return status;
  }
  const yn = v => (v ? "Available" : "Unavailable");

  /* ---------- Views ---------- */
  function setView(name) {
    const isMain = name in screenFor;
    $("view-hero").hidden = !isMain;
    pages.forEach(p => { $("view-" + p).hidden = p !== name; });
    assistant.dataset.screen = screenFor[name] || "page";
    if (isMain) lastMain = name;
    if (name === "search") { $("searchInput").focus(); fillSearchNote(); }
    if (name === "settings") fillSettings();
    if (name === "chat") { const c = $("conversation"); c.scrollTop = c.scrollHeight; $("question").focus({ preventScroll: true }); }
    if (isMain) getStatus();
  }

  // Go to the Voice screen and start the microphone if it is not already on.
  function openVoice() {
    setView("voice");
    if (typeof autoListenEnabled !== "undefined" && !autoListenEnabled) $("voiceButton").click();
  }

  async function fillSearchNote() {
    const d = status || await getStatus();
    $("searchNote").textContent = !d ? "Can't reach the Protogen server."
      : "Live internet search: " + yn(d.internetSearchAvailable).toLowerCase() + ".";
  }

  function fillList(list, rows) {
    list.replaceChildren();
    rows.forEach(([k, v]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = k; dd.textContent = v; list.append(dt, dd);
    });
  }

  async function fillSettings() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    fillList($("voiceInfo"), [
      ["Voice recognition", SR ? "Supported in this browser" : "Not supported (use Chrome or Edge)"],
      ["Browser voice", "speechSynthesis" in window ? "Available" : "Unavailable"]
    ]);
    const d = await getStatus();
    fillList($("settingsStatus"), d ? [
      ["AI", `${d.provider || "—"} · ${d.model || "—"}`],
      ["Fallback", d.localModel ? `${d.fallback} · ${d.localModel}` : "—"],
      ["Internet search", yn(d.internetSearchAvailable)],
      ["Cloud voice", yn(d.voiceAvailable)],
      ["Picture understanding", d.visionAvailable ? `Available · ${d.visionModel || ""}` : "Unavailable"]
    ] : [["Status", "Can't reach the Protogen server."]]);
  }

  function openDialog(title, text) {
    $("dialogTitle").textContent = title; $("dialogText").textContent = text;
    if (!dialog.open) dialog.showModal();
  }

  const closeMenu = () => { if (menu) menu.open = false; };
  const go = name => () => { closeMenu(); setView(name); };

  /* ---------- Switching between the two screens ---------- */
  on("chatButton", () => setView("chat"));          // glowing chat icon (Voice -> Text)
  on("collapseButton", () => setView("chat"));      // chevron at top right (Voice -> Text)
  on("composerMic", openVoice);                     // microphone beside the input (Text -> Voice + mic on)
  on("backButton", () => {                          // arrow: Text -> Voice, or page -> the screen you came from
    closeMenu();
    setView(assistant.dataset.screen === "page" ? lastMain : "voice");
  });

  /* ---------- Menu ---------- */
  on("menuAccount", go("account"));
  on("menuSettings", go("settings"));
  on("menuSearch", go("search"));
  on("menuApps", go("apps"));
  on("aboutButton", go("about"));
  on("menuProsport", () => { closeMenu(); window.location.href = "./sports.html"; });
  on("dialogClose", () => dialog.close());
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
  document.addEventListener("click", e => { if (menu && menu.open && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && menu && menu.open) closeMenu(); });

  // "+" starts a new conversation.
  on("newChat", () => { if (typeof window.protogenResetChat === "function") window.protogenResetChat(); $("question").focus(); });

  // Search uses the existing chat pipeline.
  $("searchForm").addEventListener("submit", e => {
    e.preventDefault();
    const q = $("searchInput").value.trim();
    if (!q || typeof answerQuestion !== "function") return;
    if (window.ProtogenSearch) { window.ProtogenSearch.run(q); return; }
    $("searchInput").value = "";
    setView("chat");
    answerQuestion(q);
  });

  // Voice screen title follows the assistant state.
  const titles = { listening: "Listening…", thinking: "Thinking…", speaking: "Speaking…" };
  const syncTitle = () => {
    const s = ["listening", "thinking", "speaking"].find(c => assistant.classList.contains(c));
    $("listenTitle").textContent = titles[s] || "Tap to talk";
  };
  new MutationObserver(syncTitle).observe(assistant, { attributes: true, attributeFilter: ["class"] });

  on("roastButton", async () => {
    const out = $("roastOut");
    out.textContent = "Loading…";
    try {
      if (!window.ProtogenRoasts) throw new Error("The roast engine isn't loaded.");
      out.textContent = (await window.ProtogenRoasts.getRandomRoast()).text;
    } catch (err) { out.textContent = err.message; }
  });

  on("clearChat", () => {
    if (typeof window.protogenResetChat === "function") window.protogenResetChat();
    $("clearChat").textContent = "Cleared";
    setTimeout(() => { $("clearChat").textContent = "Clear conversation"; }, 1800);
  });

  const toggle = $("motionToggle");
  try { if (localStorage.getItem("pg_motion") === "off") { root.dataset.motion = "off"; toggle.checked = false; } } catch {}
  toggle.addEventListener("change", () => {
    root.dataset.motion = toggle.checked ? "on" : "off";
    try { localStorage.setItem("pg_motion", toggle.checked ? "on" : "off"); } catch {}
  });

  /* ---------- Theme: dark / light / auto ---------- */
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const themeButtons = [...document.querySelectorAll("[data-theme-choice]")];
  const lightQuery = matchMedia("(prefers-color-scheme: light)");
  const getThemeChoice = () => {
    try { const t = localStorage.getItem("pg_theme"); return ["dark", "light", "auto"].includes(t) ? t : "dark"; }
    catch { return "dark"; }
  };
  function applyTheme(choice) {
    const resolved = choice === "auto" ? (lightQuery.matches ? "light" : "dark") : choice;
    root.dataset.theme = resolved;
    if (themeMeta) themeMeta.content = resolved === "light" ? "#eaf2ff" : "#050c3a";
    themeButtons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.themeChoice === choice)));
  }
  themeButtons.forEach(b => b.addEventListener("click", () => {
    try { localStorage.setItem("pg_theme", b.dataset.themeChoice); } catch {}
    applyTheme(b.dataset.themeChoice);
  }));
  lightQuery.addEventListener("change", () => { if (getThemeChoice() === "auto") applyTheme("auto"); });
  applyTheme(getThemeChoice());

  /* ---------- The Protogen orb: a rotating sphere of dots ---------- */
  const golden = Math.PI * (3 - Math.sqrt(5));
  const orbs = [...document.querySelectorAll("canvas[data-n]")].map(canvas => {
    const n = +canvas.dataset.n, pts = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * golden;
      pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    return { canvas, ctx: canvas.getContext("2d"), pts };
  });
  let speed = .25, amp = .012, ang = 0, last = 0;

  function draw(o, t) {
    const c = o.canvas, ctx = o.ctx, w = c.clientWidth;
    if (!w) return;
    const d = Math.min(window.devicePixelRatio || 1, 2), px = Math.round(w * d);
    if (c.width !== px) c.width = c.height = px;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, w);
    const m = w / 2, R = w * .4 * (1 + amp * .6 * Math.sin(t * 5));

    // Glass body and soft halo
    const g = ctx.createRadialGradient(m, m, R * .15, m, m, R * 1.4);
    g.addColorStop(0, "rgba(24,12,96,.85)"); g.addColorStop(.7, "rgba(70,60,220,.32)");
    g.addColorStop(.82, "rgba(90,160,255,.38)"); g.addColorStop(1, "rgba(90,160,255,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m, m, R * 1.4, 0, 7); ctx.fill();

    // Dots
    const ca = Math.cos(ang), sa = Math.sin(ang), ct = Math.cos(.35), st = Math.sin(.35);
    const size = Math.max(.6, w / 190);
    for (const p of o.pts) {
      const x1 = p[0] * ca + p[2] * sa, z1 = -p[0] * sa + p[2] * ca;
      const y2 = p[1] * ct - z1 * st, z2 = p[1] * st + z1 * ct;
      const k = 1 + amp * Math.sin(p[1] * 6 + t * 4);
      const depth = (z2 + 1) / 2, rim = Math.pow(1 - Math.abs(z2), 3);
      const u = (x1 * .6 - y2 * .5 + 1) / 2;
      let hue = 228 + 80 * u; if (x1 < 0) hue -= 46 * rim;
      const l = 52 + 24 * rim + 14 * u;
      ctx.fillStyle = `hsla(${hue},92%,${l}%,${.2 + .8 * depth})`;
      const s = size * (.55 + depth * .9);
      ctx.fillRect(m + x1 * R * k, m + y2 * R * k, s, s);
    }

    // Rim ring and light streaks
    const rg = ctx.createLinearGradient(m - R, m + R, m + R, m - R);
    rg.addColorStop(0, "rgba(80,230,255,.95)"); rg.addColorStop(.5, "rgba(130,110,255,.45)"); rg.addColorStop(1, "rgba(190,120,255,.25)");
    ctx.lineWidth = Math.max(1, w / 150); ctx.strokeStyle = rg;
    ctx.beginPath(); ctx.arc(m, m, R, 0, 7); ctx.stroke();
    if (w > 100) {
      const sway = Math.sin(t * .8 + ang) * R * .04;
      ctx.shadowColor = "rgba(120,230,255,.9)"; ctx.shadowBlur = w / 22;
      ctx.lineWidth = w / 90; ctx.lineCap = "round"; ctx.strokeStyle = "rgba(190,245,255,.85)";
      ctx.beginPath(); ctx.moveTo(m - R * .72, m - R * .3 + sway);
      ctx.quadraticCurveTo(m - R * .3, m - R * .62, m + R * .02, m - R * .12 - sway); ctx.stroke();
      ctx.lineWidth = w / 120; ctx.strokeStyle = "rgba(160,200,255,.7)";
      ctx.beginPath(); ctx.moveTo(m - R * .62, m + R * .28 - sway);
      ctx.quadraticCurveTo(m - R * .2, m + R * .05, m + R * .18, m + R * .16 + sway); ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const cl = assistant.classList;
    const still = root.dataset.motion === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ts = cl.contains("thinking") ? 2.6 : cl.contains("speaking") ? 1.4 : cl.contains("listening") ? 1 : .25;
    const ta = cl.contains("thinking") ? .09 : (cl.contains("listening") || cl.contains("speaking")) ? .05 : .012;
    const dt = Math.min((now - last) / 1000, .05); last = now;
    speed += (ts - speed) * .05; amp += (ta - amp) * .05;
    if (!still) ang += dt * speed * .6;
    const t = still ? 0 : now / 1000;
    orbs.forEach(o => { if (o.canvas.offsetParent) draw(o, t); });
  }
  requestAnimationFrame(frame);

  /* ---------- Safe doors for commands.js (voice / text control) ---------- */
  const ABOUT_TEXT = "Protogen AI — an intelligent voice companion. Created by Martin Lutherking Owino.";
  const leaveHome = () => { closeMenu(); assistant.removeAttribute("data-home"); };
  window.ProtogenNav = Object.freeze({
    go: name => { if (pages.includes(name)) { leaveHome(); setView(name); } },
    voice: () => { leaveHome(); openVoice(); },
    chat: () => { leaveHome(); setView("chat"); },
    home: () => { closeMenu(); setView("voice"); assistant.setAttribute("data-home", ""); $("composer").hidden = false; },
    back: () => $("backButton").click(),
    about: () => { leaveHome(); setView("about"); },
    newChat: () => {
      leaveHome(); setView("chat");
      if (typeof window.protogenResetChat === "function") window.protogenResetChat();
      $("question").focus();
    },
    clear: () => { if (typeof window.protogenResetChat === "function") window.protogenResetChat(); },
    sports: () => { window.location.href = "./sports.html"; }
  });

  setView("voice");   // the Voice screen is the default home screen
  getStatus();
})();