/* PROTOGEN AI - vision-ui.js
   Attach a picture (paperclip in the message box), ask about it, get an answer.
   The picture is shrunk in the browser first, so it uploads fast and stays small.
   It is sent only to YOUR server (/api/vision), never stored. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const attachBtn = $("attachButton"), input = $("imageInput"), chip = $("attachPreview");
  const composer = $("composer"), question = $("question");
  if (!attachBtn || !input || !chip || !composer || !question) return;

  const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const MAX_FILE = 20 * 1024 * 1024;
  const MAX_CHARS = 3400000;
  let image = null, busy = false, placeholderTimer = null;
  const normalPlaceholder = question.placeholder;

  function warn(message) {
    question.placeholder = message;
    clearTimeout(placeholderTimer);
    placeholderTimer = setTimeout(() => { question.placeholder = normalPlaceholder; }, 3500);
  }

  function renderChip() {
    chip.replaceChildren();
    composer.classList.toggle("has-image", !!image);
    chip.hidden = !image;
    if (!image) return;
    const img = document.createElement("img");
    img.src = image.dataUrl; img.alt = "Attached image";
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", "Remove image");
    x.addEventListener("click", () => { image = null; renderChip(); });
    chip.append(img, x);
    question.placeholder = "Ask about this image…";
  }

  function shrink(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          for (const [side, quality] of [[1280, .85], [1024, .75], [768, .65]]) {
            const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
            const c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.naturalWidth * scale));
            c.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = c.getContext("2d");
            ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(img, 0, 0, c.width, c.height);
            const dataUrl = c.toDataURL("image/jpeg", quality);
            if (dataUrl.length <= MAX_CHARS) { URL.revokeObjectURL(url); return resolve(dataUrl); }
          }
          reject(new Error("too big"));
        } catch (e) { reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("unreadable")); };
      img.src = url;
    });
  }

  attachBtn.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    if (!TYPES.includes(file.type)) return warn("Use a JPEG, PNG, WebP or GIF picture.");
    if (file.size > MAX_FILE) return warn("That picture is over 20 MB.");
    try {
      image = { dataUrl: await shrink(file), name: file.name };
      renderChip();
      question.focus();
    } catch { warn("I couldn't read that picture."); }
  });

  function remember(ask, answer) {
    try {
      chatHistory.push({ role: "user", content: "[The user shared an image] " + ask }, { role: "assistant", content: answer });
      chatHistory = chatHistory.slice(-16);
    } catch { /* history is optional */ }
  }

  async function send(text) {
    busy = true;
    const img = image;
    image = null; renderChip(); question.value = ""; question.placeholder = normalPlaceholder;
    const ask = text || "Describe this image.";

    if (window.ProtogenNav) window.ProtogenNav.chat();
    const convo = $("conversation");

    const user = document.createElement("div");
    user.className = "message user";
    const pic = document.createElement("img");
    pic.className = "user-image"; pic.alt = "Your picture"; pic.src = img.dataUrl;
    user.append(pic, document.createTextNode(ask));
    convo.appendChild(user);

    const bubble = typeof createAnswerDisplay === "function" ? createAnswerDisplay() : document.createElement("div");
    if (!bubble.className) bubble.className = "message bot";
    bubble.textContent = "Looking at your picture…";
    convo.appendChild(bubble);
    convo.scrollTop = convo.scrollHeight;
    if (typeof setState === "function") setState("thinking", "Protogen is looking at your picture...");

    try {
      const response = await fetch("/api/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: ask, image: img.dataUrl })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Server returned " + response.status + ".");
      const answer = String(data.answer || "").trim();
      if (!answer) throw new Error("The answer was empty.");

      bubble.dataset.rawAnswer = answer;
      remember(ask, answer);
      bubble.textContent = "";
      if (typeof speak === "function") await speak(answer, bubble);
      if (window.finishAnswer) window.finishAnswer(bubble);
      else bubble.textContent = answer;
    } catch (err) {
      bubble.textContent = "Sorry, I couldn't look at that picture. " + (err.message || "");
      bubble.dataset.completeAnswer = "";
      if (typeof setState === "function") setState("", "Something went wrong. Try again.");
    } finally {
      busy = false;
      convo.scrollTop = convo.scrollHeight;
    }
  }

  // Runs before the normal send code. Only takes over when a picture is attached.
  document.addEventListener("submit", e => {
    if (e.target !== composer || !image) return;
    e.preventDefault();
    e.stopPropagation();
    if (!busy) send(question.value.trim());
  }, true);
})();