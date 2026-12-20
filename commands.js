/* PROTOGEN AI - commands.js
   Lets people control the app by voice or text: "Bro, open settings",
   "change to light mode", "new chat", "stop speaking"...

   SAFETY RULES
   1. Only the fixed list of actions below can happen. Nothing is ever evaluated or run from text.
   2. A sentence only counts as a command if the WHOLE sentence matches (max 7 words),
      so normal questions like "how do I open settings in Windows?" go to the AI as usual.
   3. Actions that leave the page or delete the chat ask "Yes or no?" first.
   4. The AI model never decides these actions. This file does, before the AI is even asked. */
(function (root) {
  "use strict";

  /* ---------- 1. clean up what the person said ---------- */
  function normalize(text) {
    let t = String(text || "").toLowerCase()
      .replace(/[\u2019']/g, "")
      .replace(/[^a-z0-9\s-]/g, " ")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    for (let n = 0; n < 5; n++) {
      const before = t;
      t = t.replace(/^(?:(?:hey|hi|ok|okay)\s+)?(?:bro|protogen ai|protogen)\s+/, "")
           .replace(/^(?:please|can you|could you|would you|will you|i want you to|i want to|let us|lets)\s+/, "")
           .replace(/\s+(?:please|bro|now|for me|thanks|thank you)$/, "")
           .trim();
      if (t === before) break;
    }
    return t;
  }

  /* ---------- 2. the allowlist ---------- */
  const TARGETS = {
    "settings": "settings", "setting": "settings",
    "search": "search",
    "apps": "apps", "app": "apps", "tools": "apps",
    "account": "account", "profile": "account",
    "about protogen": "about", "about": "about",
    "text chat": "chat", "chat": "chat",
    "voice assistant": "voice", "voice mode": "voice", "voice": "voice",
    "home": "home",
    "pro sports": "sports", "pro sport": "sports", "prosports": "sports", "sports": "sports", "sport": "sports",
    "files": "files", "file": "files"
  };
  const TARGET_WORDS = Object.keys(TARGETS).sort((a, b) => b.length - a.length).join("|");
  const NAV_RE = new RegExp(
    "^(?:open|go to|goto|go back to|go back|go|show me|show|take me to|take me back to|bring up|launch|switch to|navigate to|head to|return to|back to) " +
    "(?:the |my )?(" + TARGET_WORDS + ")(?: page| screen| tab| mode)?$");

  const THEME_WORD = "(light|dark|auto|automatic|system)";
  const THEME_RES = [
    new RegExp("^(?:change|switch|turn|set|go)(?: it)?(?: over)?(?: to)? " + THEME_WORD + "(?: mode| theme)?$"),
    new RegExp("^(?:enable|use|activate|turn on|put on) (?:the )?" + THEME_WORD + "(?: mode| theme)?$"),
    new RegExp("^(?:change|set|switch) (?:the )?theme to " + THEME_WORD + "$"),
    new RegExp("^make it " + THEME_WORD + "$"),
    /^(light|dark) mode$/
  ];

  const VOICE_RE = /^(?:start|begin|turn on|activate|enable|open) (?:the )?(?:voice|voice mode|voice assistant|listening|microphone|mic)$|^(?:start|begin) listening$/;
  const STOP_RE = /^(?:stop|stop (?:talking|speaking|reading|the voice|it)|be quiet|quiet|silence|shut up)$/;
  const NEWCHAT_RE = /^(?:(?:start|open|begin|create|make) (?:a |another |a fresh )?)?new (?:chat|conversation)$|^(?:start|begin) (?:a )?(?:chat|text chat)$/;
  const CLEAR_RE = /^(?:clear|delete|erase|reset) (?:the |this |my )?(?:chat|conversation|chat history|history)$/;
  const BACK_RE = /^(?:go )?back$/;
  const YES_RE = /^(?:yes|yeah|yep|yup|sure|ok|okay|confirm|do it|go ahead|please do|affirmative)$/;
  const NO_RE = /^(?:no|nope|cancel|stop|dont|do not|never mind|nevermind|forget it)$/;

  const LABELS = {
    settings: "Settings", search: "Search", apps: "Apps", account: "Account",
    about: "About Protogen", chat: "Chat", voice: "Voice", home: "Home",
    sports: "Pro-Sports", files: "Files"
  };

  /* Returns {action, arg, label, confirm?} or null. Pure function, easy to test. */
  function parseCommand(text) {
    const t = normalize(text);
    if (!t || t.split(" ").length > 7) return null;

    let m = NAV_RE.exec(t);
    if (m) {
      const target = TARGETS[m[1]];
      if (target === "sports") {
        return { action: "nav", arg: target, label: "Opening Pro-Sports", confirm: "Open Pro-Sports? This leaves the chat page." };
      }
      return { action: "nav", arg: target, label: "Opening " + LABELS[target] };
    }
    for (const re of THEME_RES) {
      if ((m = re.exec(t))) {
        const choice = (m[1] === "automatic" || m[1] === "system") ? "auto" : m[1];
        return { action: "theme", arg: choice, label: "Theme: " + choice };
      }
    }
    if (VOICE_RE.test(t)) return { action: "nav", arg: "voice", label: "Starting voice mode" };
    if (STOP_RE.test(t)) return { action: "stop", label: "Stopped speaking" };
    if (NEWCHAT_RE.test(t)) return { action: "newChat", label: "New chat started" };
    if (CLEAR_RE.test(t)) return { action: "clear", label: "Conversation cleared", confirm: "Clear this whole conversation?" };
    if (BACK_RE.test(t)) return { action: "back", label: "Going back" };
    return null;
  }

  /* Node (tests) only needs the pure parts. */
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { parseCommand, normalize, YES_RE, NO_RE };
    return;
  }

  /* ---------- 3. feedback + confirmation (browser only) ---------- */
  let toastEl = null, toastTimer = null, pending = null;

  function toast(message, buttons) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "cmd-toast";
      toastEl.setAttribute("role", "status");
      toastEl.setAttribute("aria-live", "polite");
      document.body.appendChild(toastEl);
    }
    toastEl.replaceChildren();
    const span = document.createElement("span");
    span.textContent = message;
    toastEl.append(span);
    (buttons || []).forEach(b => toastEl.append(b));
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, buttons ? 20000 : 2600);
  }

  function hideToast() {
    if (toastEl) toastEl.classList.remove("show");
    pending = null;
  }

  function toastButton(label, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  function ask(question, run, label) {
    pending = { run, label, expires: Date.now() + 20000 };
    toast(question + " Say or tap yes / no.", [
      toastButton("Yes", () => { const p = pending; hideToast(); if (p) p.run(); }),
      toastButton("No", () => { hideToast(); toast("Cancelled."); })
    ]);
  }

  /* ---------- 4. run an allowed action ---------- */
  function run(cmd) {
    const nav = root.ProtogenNav;
    if (!nav) { toast("Navigation isn't ready yet."); return; }
    switch (cmd.action) {
      case "nav":
        if (cmd.arg === "files") { toast("File uploads aren't available yet."); return; }
        if (cmd.arg === "sports") nav.sports();
        else if (cmd.arg === "voice") nav.voice();
        else if (cmd.arg === "chat") nav.chat();
        else if (cmd.arg === "home") nav.home();
        else if (cmd.arg === "about") nav.about();
        else nav.go(cmd.arg);
        break;
      case "theme": {
        const btn = document.querySelector('[data-theme-choice="' + cmd.arg + '"]');
        if (btn) btn.click();
        break;
      }
      case "stop":
        if (typeof root.stopSpeaking === "function") root.stopSpeaking();
        break;
      case "newChat": nav.newChat(); break;
      case "clear": nav.clear(); break;
      case "back": nav.back(); break;
      default: return;
    }
    toast(cmd.label);
  }

  /* ---------- 5. entry point used by script.js ---------- */
  /* Returns true when the text was a command (so it is NOT sent to the AI). */
  function handle(text) {
    const t = normalize(text);

    if (pending) {
      const p = pending;
      if (Date.now() <= p.expires) {
        if (YES_RE.test(t)) { hideToast(); p.run(); return true; }
        if (NO_RE.test(t)) { hideToast(); toast("Cancelled."); return true; }
      }
      hideToast();
    }

    const cmd = parseCommand(text);
    if (!cmd) return false;

    if (cmd.confirm) ask(cmd.confirm, () => run(cmd), cmd.label);
    else run(cmd);
    return true;
  }

  root.ProtogenCommands = Object.freeze({ handle, parseCommand });
})(typeof window !== "undefined" ? window : globalThis);