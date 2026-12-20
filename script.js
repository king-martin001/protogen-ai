/* =========================================================
   PROTOGEN AI — COMPLETE MAIN SCRIPT
   Streaming answers | Synchronized speech | Apple-style orb
   ========================================================= */

"use strict";

/* =========================================================
   A. HTML ELEMENTS
========================================================= */

const assistant = document.getElementById("assistant");
const greeting = document.getElementById("greeting");
const headline = document.getElementById("headline");
const statusText = document.getElementById("status");
const conversation = document.getElementById("conversation");
const composer = document.getElementById("composer");
const questionInput = document.getElementById("question");
const chatButton = document.getElementById("chatButton");
const voiceButton = document.getElementById("voiceButton");
const stopButton = document.getElementById("stopButton");

const SpeechRecognition =
  window.SpeechRecognition || window.webkitSpeechRecognition;

const speechSupported = "speechSynthesis" in window;

/* =========================================================
   APPLICATION STATE
========================================================= */

let recognition = null;

let isListening = false;
let autoListenEnabled = false;
let requestInProgress = false;
let speechActive = false;

let chatHistory = [];
let selectedVoice = null;

let currentAudio = null;
let currentAudioUrl = null;
let currentAudioCancel = null;
let currentBrowserCancel = null;

let speechGeneration = 0;
let chatAbortController = null;

let silenceTimer = null;
let listeningRestartTimer = null;

/* =========================================================
   REQUIRED ELEMENT CHECK
========================================================= */

if (
  !assistant ||
  !statusText ||
  !conversation ||
  !composer ||
  !questionInput ||
  !voiceButton
) {
  console.error("PROTOGEN: Required HTML elements are missing.");
}

/* =========================================================
   ASSISTANT STATE
========================================================= */

function setState(state, message = "") {
  if (!assistant || !statusText) return;

  assistant.classList.remove(
    "listening",
    "thinking",
    "speaking"
  );

  if (state) {
    assistant.classList.add(state);
  }

  statusText.textContent = message;
}

/* =========================================================
   COMPOSER VISIBILITY
========================================================= */

function hideComposer() {
  if (composer) composer.hidden = true;
}

function showComposer() {
  if (!composer) return;
  composer.hidden = false;
  questionInput.focus({ preventScroll: true });
}

/* =========================================================
   TEXT ICON
========================================================= */

if (chatButton) {
  chatButton.addEventListener("click", () => {
    if (composer.hidden) {
      showComposer();
    } else {
      hideComposer();
    }
  });
}

hideComposer();

/* =========================================================
   ANSWER DISPLAY
========================================================= */

function styleAnswerBubble(bubble) {
  if (bubble) bubble.style.opacity = "1";
}

function createAnswerDisplay(provider = "") {
  if (!conversation) return null;

  const bubble = document.createElement("div");

  bubble.className = "message bot";
  bubble.textContent = "";
  bubble.setAttribute("role", "status");
  bubble.dataset.completeAnswer = "";

  if (provider) {
    bubble.dataset.provider = provider;
  }

  bubble.title = "Click to hear the answer again";

  styleAnswerBubble(bubble);

  bubble.addEventListener("click", event => {
    // Do not replay when the person clicks a button, link, code or table,
    // or is selecting text to copy it.
    if (event.target.closest("a, button, pre, table")) return;
    if (window.getSelection && String(window.getSelection()).trim()) return;

    const completeAnswer = bubble.dataset.completeAnswer;

    if (completeAnswer) {
      Promise.resolve(speak(completeAnswer, bubble)).then(() => {
        if (window.finishAnswer) window.finishAnswer(bubble);
      });
    }
  });

  return bubble;
}

function appendAnswerGroup(bubble, group) {
  if (!bubble || !group) return;

  spokenNow = group;
  bubble.dataset.shown = ((bubble.dataset.shown || "") + " " + group).trim();
  renderRich(bubble, bubble.dataset.shown);

  if (!bubble.isConnected) conversation.appendChild(bubble);

  conversation.scrollTop = conversation.scrollHeight;
}

async function hideAnswerGroup() {
  /* Answers now stay in the chat history. */
}

/* ---------- Chat rendering helpers ---------- */
function renderRich(el, text) {
  const clean = String(text || "").replace(/\*\*/g, "").replace(/^#{1,6}\s*/gm, "");
  const re = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"])/g;
  const nodes = [];
  let last = 0, m;

  while ((m = re.exec(clean)) !== null) {
    if (m.index > last) nodes.push(document.createTextNode(clean.slice(last, m.index)));
    const a = document.createElement("a");
    a.href = m[2] || m[3];
    a.textContent = m[1] || m[3];
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.addEventListener("click", e => e.stopPropagation());
    nodes.push(a);
    last = re.lastIndex;
  }
  if (last < clean.length) nodes.push(document.createTextNode(clean.slice(last)));
  el.replaceChildren(...nodes);
}

function addUserMessage(text) {
  const el = document.createElement("div");
  el.className = "message user";
  el.textContent = text;
  conversation.appendChild(el);
  conversation.scrollTop = conversation.scrollHeight;
}

function svgIcon(d) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", d);
  svg.appendChild(p);
  return svg;
}

function renderSources(bubble, sources) {
  if (!bubble || !bubble.isConnected || !Array.isArray(sources)) return;

  const items = [];
  const seen = new Set();

  for (const s of sources) {
    const url = typeof s === "string" ? s : (s && (s.url || s.link));
    if (!/^https?:\/\//i.test(url || "") || seen.has(url) || items.length >= 4) continue;
    seen.add(url);
    let host = url;
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch {}
    items.push({ url, host, title: (s && s.title) || host });
  }

  if (!items.length) return;

  const box = document.createElement("div");
  box.className = "sources";

  const label = document.createElement("div");
  label.className = "sources-label";
  label.append(svgIcon("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"), document.createTextNode("Learn more:"));
  box.appendChild(label);

  items.forEach((item, i) => {
    const a = document.createElement("a");
    a.className = "source-card" + (i ? " extra" : "");
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const thumb = document.createElement("span");
    thumb.className = "thumb";
    thumb.textContent = item.host.charAt(0).toUpperCase();
    const txt = document.createElement("span");
    txt.className = "txt";
    const t = document.createElement("strong");
    t.textContent = item.title;
    const h = document.createElement("span");
    h.className = "host";
    h.textContent = item.host;
    txt.append(t, h);
    a.append(thumb, txt, svgIcon("M9 6l6 6-6 6"));
    box.appendChild(a);
  });

  const actions = document.createElement("div");
  actions.className = "src-actions";

  const open = document.createElement("a");
  open.className = "pill";
  open.href = items[0].url;
  open.target = "_blank";
  open.rel = "noopener noreferrer";
  open.append(svgIcon("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9S14.5 18.5 12 21c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"), document.createTextNode("Open Link"));
  actions.appendChild(open);

  if (items.length > 1) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "pill";
    more.textContent = "Show More ↓";
    more.addEventListener("click", () => {
      const expanded = box.classList.toggle("expanded");
      more.textContent = expanded ? "Show Less ↑" : "Show More ↓";
    });
    actions.appendChild(more);
  }

  box.appendChild(actions);
  bubble.after(box);
  conversation.scrollTop = conversation.scrollHeight;
}

/* =========================================================
   VOICE SELECTION
========================================================= */

function chooseMaleVoice() {
  if (!speechSupported) return null;

  const voices = window.speechSynthesis.getVoices();

  const english = voices.filter(voice =>
    /^en([-_]|$)/i.test(voice.lang)
  );

  const preferred = [
    /microsoft.*(guy|ryan|david|mark|james|christopher)/i,
    /\b(guy|ryan|david|daniel|alex|fred|tom|james)\b/i,
    /google.*english/i,
    /microsoft.*english/i
  ];

  for (const pattern of preferred) {
    const match = english.find(voice =>
      pattern.test(voice.name)
    );

    if (match) return match;
  }

  return (
    english.find(voice => /en-US/i.test(voice.lang)) ||
    english[0] ||
    null
  );
}

function loadVoices() {
  selectedVoice = chooseMaleVoice();

  console.log(
    "PROTOGEN browser voice:",
    selectedVoice?.name || "Default voice"
  );
}

if (speechSupported) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

/* =========================================================
   B. CLEAN TEXT BEFORE SPEAKING
========================================================= */

function prepareSpeech(text) {
  let s = String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/https?:\/\/\S+/g, "the link")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, " ");

  s = s
    .replace(
      /\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,
      "$1 divided by $2"
    )
    .replace(
      /\\sqrt\s*\{([^{}]+)\}/g,
      "the square root of $1"
    )
    .replace(/\\times\b/g, " multiplied by ")
    .replace(/\\cdot\b/g, " times ")
    .replace(/\\div\b/g, " divided by ")
    .replace(/\\pm\b/g, " plus or minus ")
    .replace(/\\leq?\b/g, " is less than or equal to ")
    .replace(/\\geq?\b/g, " is greater than or equal to ")
    .replace(/\\neq\b/g, " is not equal to ")
    .replace(/\\pi\b/g, " pi ")
    .replace(/\\infty\b/g, " infinity ")
    .replace(/\\text\s*\{([^{}]+)\}/g, "$1")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/²/g, " squared")
    .replace(/³/g, " cubed")
    .replace(/√\s*/g, " square root of ")
    .replace(/≤/g, " is less than or equal to ")
    .replace(/≥/g, " is greater than or equal to ")
    .replace(/≠/g, " is not equal to ")
    .replace(/≈/g, " is approximately ")
    .replace(/×/g, " multiplied by ")
    .replace(/÷/g, " divided by ")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}

/* =========================================================
   SENTENCE GROUPING
   Two sentences are displayed together.
========================================================= */

function splitIntoSentences(text) {
  const clean = String(text || "").trim();

  if (!clean) return [];

  if (typeof Intl.Segmenter === "function") {
    try {
      const segmenter = new Intl.Segmenter("en", {
        granularity: "sentence"
      });

      return Array.from(
        segmenter.segment(clean),
        item => item.segment.trim()
      ).filter(Boolean);

    } catch (error) {
      console.warn("Sentence segmentation fallback:", error);
    }
  }

  return (
    clean.match(/[^.!?]+(?:[.!?]+["')\]]*|$)/g) || [clean]
  )
    .map(sentence => sentence.trim())
    .filter(Boolean);
}

function splitIntoDisplayGroups(text, sentencesPerGroup = 2) {
  const sentences = splitIntoSentences(text);
  const groups = [];

  for (let i = 0; i < sentences.length; i += sentencesPerGroup) {
    groups.push(
      sentences.slice(i, i + sentencesPerGroup).join(" ")
    );
  }

  return groups;
}

/* =========================================================
   SPLIT LONG SPEECH INTO API-SAFE CHUNKS
========================================================= */

function splitSpeech(text, maxLength = 185) {
  const sentences = splitIntoSentences(text);
  const chunks = [];

  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > maxLength) {
      if (current) {
        chunks.push(current);
        current = "";
      }

      let part = "";

      for (const word of sentence.split(/\s+/)) {
        const candidate = part ? `${part} ${word}` : word;

        if (candidate.length > maxLength && part) {
          chunks.push(part);
          part = word;
        } else {
          part = candidate;
        }
      }

      if (part) chunks.push(part);
      continue;
    }

    const candidate = current
      ? `${current} ${sentence}`
      : sentence;

    if (candidate.length <= maxLength) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      current = sentence;
    }
  }

  if (current) chunks.push(current);

  return chunks;
}

/* =========================================================
   STOP ALL SPEECH
========================================================= */

let spokenNow = "";

function idleState() {
  if (isListening) setState("listening", "Listening... speak naturally.");
  else setState("", "Ready to help");
}

function normWords(t) {
  return String(t || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
}

// True when the mic is just hearing Protogen's own voice.
function isEcho(heard) {
  const h = normWords(heard);
  if (!h.length) return true;
  const spoken = new Set(normWords(spokenNow));
  const hits = h.filter(w => spoken.has(w)).length;
  return hits / h.length >= 0.6;
}

// Voice barge-in: cancel thinking/streaming/speech immediately.
function interruptNow() {
  if (chatAbortController) {
    chatAbortController.abort();
    chatAbortController = null;
  }
  stopSpeaking();
  requestInProgress = false;
  setState("listening", "Listening... speak naturally.");
}

function stopSpeaking() {
  speechGeneration++;
  spokenNow = "";
  speechActive = false;

  if (currentAudio) {
    const audio = currentAudio;
    currentAudio = null;

    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }

  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }

  if (currentAudioCancel) {
    const cancel = currentAudioCancel;
    currentAudioCancel = null;
    cancel();
  }

  if (currentBrowserCancel) {
    const cancel = currentBrowserCancel;
    currentBrowserCancel = null;
    cancel();
  }

  if (speechSupported) {
    window.speechSynthesis.cancel();
  }
}

/* =========================================================
   PLAY GENERATED AUDIO
========================================================= */

function playAudioBlob(blob, generation) {
  return new Promise((resolve, reject) => {
    if (generation !== speechGeneration) {
      resolve();
      return;
    }

    const url = URL.createObjectURL(blob);
    currentAudioUrl = url;

    const audio = new Audio(url);
    currentAudio = audio;

    let finished = false;

    function cleanup() {
      if (finished) return;

      finished = true;

      audio.onended = null;
      audio.onerror = null;

      if (currentAudioUrl === url) {
        URL.revokeObjectURL(url);
        currentAudioUrl = null;
      }

      if (currentAudio === audio) {
        currentAudio = null;
      }

      currentAudioCancel = null;
    }

    function finish() {
      if (finished) return;

      cleanup();
      resolve();
    }

    currentAudioCancel = finish;
    audio.onended = finish;

    audio.onerror = () => {
      if (finished) return;

      cleanup();
      reject(new Error("Generated voice could not be played."));
    };

    audio.play().catch(error => {
      if (finished) return;

      cleanup();
      reject(error);
    });
  });
}

/* =========================================================
   C. BROWSER VOICE FALLBACK
========================================================= */

function speakWithBrowser(text, generation) {
  if (!speechSupported) {
    return Promise.reject(
      new Error("Browser speech is unavailable.")
    );
  }

  const chunks = splitSpeech(text, 220);

  return new Promise((resolve, reject) => {
    let index = 0;
    let finished = false;

    function finish() {
      if (finished) return;

      finished = true;
      currentBrowserCancel = null;
      resolve();
    }

    currentBrowserCancel = finish;

    function next() {
      if (finished) return;

      if (generation !== speechGeneration) {
        finish();
        return;
      }

      if (index >= chunks.length) {
        finish();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(
        chunks[index]
      );

      if (!selectedVoice) {
        selectedVoice = chooseMaleVoice();
      }

      if (selectedVoice) {
        utterance.voice = selectedVoice;
        utterance.lang = selectedVoice.lang;
      } else {
        utterance.lang = "en-US";
      }

      utterance.rate = 0.94;
      utterance.pitch = 0.96;
      utterance.volume = 1;

      utterance.onstart = () => {
        if (generation === speechGeneration) {
          setState("speaking", "Protogen is speaking...");
        }
      };

      utterance.onend = () => {
        if (generation !== speechGeneration) {
          finish();
          return;
        }

        index++;
        window.setTimeout(next, 100);
      };

      utterance.onerror = event => {
        if (generation !== speechGeneration) {
          finish();
          return;
        }

        console.error("Browser speech error:", event.error);

        if (finished) return;

        finished = true;
        currentBrowserCancel = null;

        reject(new Error("Browser speech playback failed."));
      };

      window.speechSynthesis.speak(utterance);
    }

    next();
  });
}

/* =========================================================
   NORMAL ANSWER PLAYBACK
   Used when someone clicks an answer to replay it.
========================================================= */

async function speak(text, bubble = null) {
  const clean = prepareSpeech(text);

  if (!clean) return;

  stopSpeaking();

  const generation = speechGeneration;
  speechActive = true;

  const displayBubble = bubble || createAnswerDisplay();

  if (displayBubble) {
    displayBubble.textContent = "";
    displayBubble.dataset.shown = "";
    displayBubble.dataset.completeAnswer = clean;
    styleAnswerBubble(displayBubble);
  }

  const groups = splitIntoDisplayGroups(clean, 2);

  if (!groups.length) {
    speechActive = false;
    return;
  }

  let useBrowserVoice = false;

  setState("speaking", "Preparing voice...");

  try {
    for (let i = 0; i < groups.length; i++) {
      if (generation !== speechGeneration) return;

      const group = groups[i];

      if (!useBrowserVoice) {
        try {
          const chunks = splitSpeech(group, 185);

          for (const chunk of chunks) {
            if (generation !== speechGeneration) return;

            const response = await fetch("/api/speech", {
              method: "POST",
              headers: {
                "Content-Type": "application/json"
              },
              body: JSON.stringify({ text: chunk }),
              cache: "no-store",
              signal: AbortSignal.timeout(65000)
            });

            if (!response.ok) {
              throw new Error("Voice service unavailable.");
            }

            const blob = await response.blob();

            if (!blob.size) {
              throw new Error("Empty audio received.");
            }

            if (generation !== speechGeneration) return;

            appendAnswerGroup(displayBubble, group);

            setState(
              "speaking",
              `Protogen is speaking... ${i + 1} of ${groups.length}`
            );

            await playAudioBlob(blob, generation);
          }

        } catch (error) {
          if (generation !== speechGeneration) return;

          console.warn("Switching to browser voice:", error);
          useBrowserVoice = true;
        }
      }

      if (useBrowserVoice) {
        if (generation !== speechGeneration) return;

        appendAnswerGroup(displayBubble, group);

        setState(
          "speaking",
          `Protogen is speaking... ${i + 1} of ${groups.length}`
        );

        await speakWithBrowser(group, generation);
      }

      if (generation !== speechGeneration) return;

    }

    if (generation !== speechGeneration) return;

    hideAnswerGroup(displayBubble, generation);

    speechActive = false;
    idleState();
    scheduleListeningRestart();

  } catch (error) {
    if (generation !== speechGeneration) return;

    console.error("Replay speech error:", error);
    speechActive = false;
    setState("", "Voice playback failed.");
    scheduleListeningRestart();
  }
}


/* =========================================================
   STREAMING SENTENCE QUEUE
   Receives answer groups while the server is still responding.
========================================================= */
function createAnswerGroupQueue() {
  const items = [];
  const waiters = [];

  let closed = false;
  let failure = null;

  return {
    push(item) {
      if (closed) return;

      if (waiters.length) {
        waiters.shift().resolve({
          value: item,
          done: false
        });
      } else {
        items.push(item);
      }
    },

    close() {
      closed = true;

      while (waiters.length) {
        waiters.shift().resolve({ done: true });
      }
    },

    fail(error) {
      failure = error;
      closed = true;

      while (waiters.length) {
        waiters.shift().reject(error);
      }
    },

    next() {
      if (items.length) {
        return Promise.resolve({
          value: items.shift(),
          done: false
        });
      }

      if (failure) {
        return Promise.reject(failure);
      }

      if (closed) {
        return Promise.resolve({ done: true });
      }

      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
      });
    },

    [Symbol.asyncIterator]() {
      return this;
    }
  };
}

/* =========================================================
   SENTENCE GROUPER
   Converts incoming tokens into groups of two sentences.
========================================================= */

function createSentenceGrouper(queue) {
  let sentences = [];
  let pendingText = "";
  let firstGroupSent = false;

  function addSentence(sentence) {
    if (!sentence.trim()) return;

    sentences.push(sentence.trim());

    // The first group starts speech as early as possible.
    const ready = firstGroupSent
      ? sentences.length === 2
      : sentences.join(" ").length >= 25;

    if (ready) {
      queue.push(sentences.join(" "));
      sentences = [];
      firstGroupSent = true;
    }
  }

  function extractSentences(flush = false) {
    const pattern = /[.!?]+(?:["')\]]*)?(?=\s|$)/g;

    let match;
    let lastIndex = 0;

    while ((match = pattern.exec(pendingText)) !== null) {
      const end = pattern.lastIndex;

      addSentence(pendingText.slice(lastIndex, end));

      lastIndex = end;

      while (/\s/.test(pendingText[lastIndex] || "")) {
        lastIndex++;
      }
    }

    pendingText = pendingText.slice(lastIndex);

    if (flush && pendingText.trim()) {
      addSentence(pendingText);
      pendingText = "";
    }
  }

  return {
    addToken(text) {
      pendingText += text;
      extractSentences();
    },

    finish() {
      extractSentences(true);

      if (sentences.length) {
        queue.push(sentences.join(" "));
        sentences = [];
      }
    }
  };
}

/* =========================================================
   D. READ SERVER JSON RESPONSES
========================================================= */

async function readServerResponse(response) {
  const raw = await response.text();

  let data = {};

  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error("The server returned invalid JSON.");
  }

  if (!response.ok) {
    throw new Error(
      data.error ||
      data.details ||
      `Server returned HTTP ${response.status}.`
    );
  }

  return data;
}

/* =========================================================
   READ THE STREAMING ENDPOINT
   Server events: meta, token, done, error.
========================================================= */

async function readStreamingResponse(response, signal, queue) {
  if (!response.ok) {
    const raw = await response.text();

    let message = `Server returned HTTP ${response.status}.`;

    try {
      const data = raw ? JSON.parse(raw) : {};
      message = data.error || data.details || message;
    } catch {}

    throw new Error(message);
  }

  if (!response.body) {
    throw new Error("Streaming is not supported by this browser.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();

  const grouper = createSentenceGrouper(queue);

  let buffer = "";
  let answer = "";
  let finalEvent = null;

  function processLine(line) {
    if (!line.trim()) return;

    let event;

    try {
      event = JSON.parse(line);
    } catch {
      console.warn("PROTOGEN ignored a malformed stream line.");
      return;
    }

    if (event.type === "meta") {
      console.log(
        "PROTOGEN streaming provider:",
        event.provider,
        "Model:",
        event.model
      );
    }

    if (event.type === "token") {
      const token = event.text || "";

      answer += token;
      grouper.addToken(token);
    }

    if (event.type === "done") {
      finalEvent = event;

      if (typeof event.answer === "string") {
        answer = event.answer;
      }
    }

    if (event.type === "error") {
      throw new Error(event.error || event.message || "Streaming failed.");
    }
  }

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Request stopped.", "AbortError");
      }

      const { value, done } = await reader.read();

      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        processLine(line);
      }
    }

    buffer += decoder.decode();

    if (buffer.trim()) {
      processLine(buffer);
    }

    if (!answer.trim()) {
      throw new Error(
        "The streaming server returned an empty answer."
      );
    }

    if (!finalEvent) {
      console.warn("PROTOGEN stream ended without a final event; using the received text.");
      finalEvent = {};
    }

    grouper.finish();

    return {
      answer: answer.trim(),
      provider: finalEvent.provider || "AI",
      model: finalEvent.model || "",
      searchedInternet: Boolean(finalEvent.searchedInternet),
      sources: finalEvent.sources || []
    };

  } catch (error) {
    queue.fail(error);
    throw error;

  } finally {
    reader.releaseLock();
  }
}

/* LIVE STREAMING SPEECH PLAYBACK */

async function speakStreamingGroups(queue, bubble) {
  const generation = speechGeneration;

  speechActive = true;

  let useBrowserVoice = false;
  let groupNumber = 0;

  async function generateKokoroAudio(chunk) {
    try {
      const response = await fetch("/api/speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ text: chunk }),
        cache: "no-store",
        signal: AbortSignal.timeout(65000)
      });

      if (!response.ok) {
        throw new Error("Kokoro voice service unavailable.");
      }

      const blob = await response.blob();

      if (!blob.size) {
        throw new Error("Kokoro returned empty audio.");
      }

      return { blob };

    } catch (error) {
      return { error };
    }
  }

  try {
    setState("thinking", "Preparing voice...");

    for await (const group of queue) {
      if (generation !== speechGeneration) return;

      groupNumber++;

      if (useBrowserVoice) {
        appendAnswerGroup(bubble, group);

        setState(
          "speaking",
          `Protogen is speaking... Group ${groupNumber}`
        );

        await speakWithBrowser(group, generation);

      } else {
        const chunks = splitSpeech(group, 185);

        let playedAnyChunk = false;
        let browserHandledGroup = false;

        if (chunks.length) {
          // Generate the first chunk.
          let nextAudio = generateKokoroAudio(chunks[0]);

          for (let i = 0; i < chunks.length; i++) {
            if (generation !== speechGeneration) return;

            const result = await nextAudio;

            if (generation !== speechGeneration) return;

            if (result.error) {
              console.warn(
                "Switching to browser voice:",
                result.error
              );

              useBrowserVoice = true;
              browserHandledGroup = true;

              if (!playedAnyChunk) {
                appendAnswerGroup(bubble, group);

                setState(
                  "speaking",
                  `Protogen is speaking... Group ${groupNumber}`
                );

                await speakWithBrowser(group, generation);

              } else {
                for (let j = i; j < chunks.length; j++) {
                  if (generation !== speechGeneration) return;

                  await speakWithBrowser(chunks[j], generation);
                }
              }

              break;
            }

            if (!playedAnyChunk) {
              appendAnswerGroup(bubble, group);
            }

            setState(
              "speaking",
              `Protogen is speaking... Group ${groupNumber}`
            );

            playedAnyChunk = true;

            // Start playing the current chunk.
            const playbackTask = playAudioBlob(
              result.blob,
              generation
            );

            // Prepare the next chunk while the current
            // chunk is playing.
            if (i + 1 < chunks.length) {
              nextAudio = generateKokoroAudio(chunks[i + 1]);
            }

            await playbackTask;
          }
        }

        // Handle an empty group safely.
        if (!chunks.length) {
          appendAnswerGroup(bubble, group);
          await speakWithBrowser(group, generation);
        }
      }

      if (generation !== speechGeneration) return;

    }

    if (generation !== speechGeneration) return;

    // Last text lingers 5s without blocking listening.
    hideAnswerGroup(bubble, generation);

    speechActive = false;
    idleState();
    scheduleListeningRestart();

  } catch (error) {
    if (generation !== speechGeneration) return;

    console.error("Live speech error:", error);

    speechActive = false;
    setState("", "Voice playback failed.");
    scheduleListeningRestart();
  }
}



/* =========================================================
   E. SEND QUESTION TO PROTOGEN AI
   Streaming answers + speech queue
========================================================= */
function getSportsDashboardUrl(message) {
    const text = String(message || "").toLowerCase().trim();

    if (!text) return null;

    const dashboardIntent =
        /\b(open|show|display|launch|go to|take me to|bring up|navigate to|visit)\b.*\b(sports?|dashboard|scoreboard|sport center|sport centre)\b|\b(sports? dashboard|sports? page|scoreboard)\b/;

    const sports = {
        football: /\b(football|soccer|premier league|la liga|serie a|bundesliga|champions league|europa league|fifa)\b/,
        basketball: /\b(basketball|nba|wnba)\b/,
        tennis: /\b(tennis|wimbledon|atp|wta)\b/,
        cricket: /\b(cricket|ipl|test match|t20)\b/,
        formula1: /\b(formula 1|formula one|f1)\b/,
        rugby: /\b(rugby)\b/,
        baseball: /\b(baseball|mlb)\b/,
        "american-football": /\b(american football|nfl|super bowl)\b/,
        hockey: /\b(ice hockey|nhl)\b/,
        volleyball: /\b(volleyball)\b/,
        golf: /\b(golf|pga tour)\b/,
        mma: /\b(mma|ufc|boxing|boxer)\b/,
        motorsport: /\b(motorsport|nascar|motogp|rally racing)\b/,
        esports: /\b(esports|e-sports|league of legends|valorant|dota 2)\b/
    };

    const sportsIntent =
        /\b(fixtures?|matches|scores?|results?|standings|tables?|league table|schedule|upcoming games|live games|live score|who won|match today)\b/;

    const isDashboardRequest = dashboardIntent.test(text);
    const isSportsInformationRequest = sportsIntent.test(text);

    if (!isDashboardRequest && !isSportsInformationRequest) return null;

    let selectedSport = "all";

    for (const [sport, pattern] of Object.entries(sports)) {
        if (pattern.test(text)) {
            selectedSport = sport;
            break;
        }
    }

    let view = "home";

    if (/\b(standings|table|tables|league table)\b/.test(text)) {
        view = "standings";
    } else if (/\b(fixtures?|schedule|upcoming)\b/.test(text)) {
        view = "fixtures";
    } else if (/\b(results?|who won)\b/.test(text)) {
        view = "results";
    } else if (/\b(live|currently playing)\b/.test(text)) {
        view = "live";
    }

    const params = new URLSearchParams({
        sport: selectedSport,
        view,
        query: message
    });

    return "/sports.html?" + params.toString();
}
async function answerQuestion(question, fromTyping = false) {

      // App-control commands ("open settings", "light mode", "new chat"...) are
    // handled first and are never sent to the AI.
    if (window.ProtogenCommands && window.ProtogenCommands.handle(question)) {
        if (fromTyping && questionInput) questionInput.value = "";
        return;
    }

    const sportsUrl = getSportsDashboardUrl(question);

    if (sportsUrl) {
        window.location.assign(sportsUrl);
        return;
    }
    const message = String(question || "").trim();

    if (!message) return;

// A new question cancels the previous request and speech immediately.
    if (chatAbortController) {
        chatAbortController.abort();
        chatAbortController = null;
    }

    stopSpeaking();
    requestInProgress = true;

    const controller = new AbortController();
    chatAbortController = controller;

    // Hide the typing box immediately after submission.
    if (fromTyping) {
        questionInput.value = "";
        hideComposer();
    }

    addUserMessage(message);

    // Mic stays on so the user can interrupt.

    setState("thinking", "Protogen is thinking...");

    const queue = createAnswerGroupQueue();
    const bubble = createAnswerDisplay();

    // Start speech playback while the answer streams.
    const speechTask = speakStreamingGroups(queue, bubble);

    try {
        const response = await fetch("/api/chat/stream", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: message,
                history: chatHistory.slice(-16)
            }),
            cache: "no-store",
            signal: controller.signal
        });

        // Read the incoming streaming answer.
        const result = await readStreamingResponse(
            response,
            controller.signal,
            queue
        );

        // Save the conversation history.
        chatHistory.push({
            role: "user",
            content: message
        });

        chatHistory.push({
            role: "assistant",
            content: result.answer
        });

        chatHistory = chatHistory.slice(-16);

        // Save the complete answer for replay.
        bubble.dataset.completeAnswer = prepareSpeech(result.answer);
        bubble.dataset.provider = result.provider || "AI";
        bubble.dataset.rawAnswer = result.answer;
        renderSources(bubble, result.sources);

        console.log("PROTOGEN complete answer:", result.answer);
        console.log("PROTOGEN provider:", result.provider);
        console.log("PROTOGEN model:", result.model);
        console.log("Internet search used:", result.searchedInternet);

        if (result.sources && result.sources.length > 0) {
            console.log("PROTOGEN sources:", result.sources);
        }

        // Tell the speech queue that the answer is complete.
        queue.close();

        // Wait until Protogen finishes speaking.
        await speechTask;

        // Swap the plain text for the nicely formatted version.
        if (window.finishAnswer) window.finishAnswer(bubble);

    } catch (error) {
        queue.fail(error);

        if (error.name === "AbortError" || controller.signal.aborted) {
            console.log("PROTOGEN request stopped.");
            return;
        }

        console.error("PROTOGEN request failed:", error);

        if (bubble.isConnected) {
            bubble.remove();
        }

        const errorBubble = createAnswerDisplay();

        if (errorBubble) {
            errorBubble.textContent =
                "Sorry, I couldn't complete that request. " +
                (error.message || "Please try again.");

            errorBubble.dataset.completeAnswer = "";
            conversation.appendChild(errorBubble);
        }

        setState("", "Something went wrong. Try again.");

    } finally {
        const isCurrent = chatAbortController === controller;

        if (isCurrent) {
            chatAbortController = null;
            requestInProgress = false;
        }

        if (isCurrent && !speechActive && !controller.signal.aborted) {
            if (statusText.textContent === "Protogen is thinking...") {
                idleState();
            }
            scheduleListeningRestart();
        }
    }
}

/* =========================================================
   TEXT INPUT SUPPORT
   Enter and Send both submit the form.
========================================================= */

if (composer) {
    composer.addEventListener("submit", event => {
        event.preventDefault();

        const question = questionInput.value.trim();

if (!question) return;

answerQuestion(question, true);
    });
}

/* =========================================================
   F. AUTOMATIC LISTENING RESTART
========================================================= */
function scheduleListeningRestart() {
    if (!autoListenEnabled) return;

    if (listeningRestartTimer) {
        clearTimeout(listeningRestartTimer);
    }

    listeningRestartTimer = window.setTimeout(() => {
        listeningRestartTimer = null;

        if (!autoListenEnabled) return;
        if (isListening) return;

        // Keep listening even while Protogen is thinking or speaking.
        beginRecognition();

    }, 600);
}

/* =========================================================
   STOP RECOGNITION
========================================================= */

function stopRecognition() {
    if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
    }

    if (listeningRestartTimer) {
        clearTimeout(listeningRestartTimer);
        listeningRestartTimer = null;
    }

    if (recognition) {
        try {
            recognition.stop();
        } catch (error) {
            console.warn("Recognition already stopped:", error);
        }
    }

    isListening = false;

    if (voiceButton) {
        voiceButton.setAttribute(
            "aria-label",
            "Start voice input"
        );
    }
}

/* =========================================================
   STOP CONTROL
========================================================= */

function stopEverything() {
    autoListenEnabled = false;

    stopRecognition();
    stopSpeaking();

    if (chatAbortController) {
        chatAbortController.abort();
        chatAbortController = null;
    }

    requestInProgress = false;

    hideComposer();

    if (conversation) {
        conversation.replaceChildren();
    }

    setState("", "Stopped.");
}

if (stopButton) {
    stopButton.addEventListener("click", stopEverything);
}

/* =========================================================
   KEYBOARD SHORTCUTS
========================================================= */

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        const dlg = document.getElementById("utilityDialog");
        const mnu = document.querySelector(".menu-container");

        // Escape closes an open dialog or menu without stopping Protogen.
        if ((dlg && dlg.open) || (mnu && mnu.open)) return;

        stopEverything();
    }
});

/* =========================================================
   START SPEECH RECOGNITION
========================================================= */

function beginRecognition() {
    if (!SpeechRecognition) {
        setState(
            "",
            "Voice recognition is unavailable. Use Chrome or Edge."
        );
        return;
    }

    if (!autoListenEnabled) return;
    if (isListening) return;

    const activeRecognition = new SpeechRecognition();

    recognition = activeRecognition;

    activeRecognition.lang = "en-US";
    activeRecognition.continuous = true;
    activeRecognition.interimResults = true;
    activeRecognition.maxAlternatives = 1;

    let finalTranscript = "";

    isListening = true;

    if (voiceButton) {
        voiceButton.setAttribute(
            "aria-label",
            "Stop voice input"
        );
    }

    setState("listening", "Listening... speak naturally.");

    activeRecognition.onresult = event => {
        let interimTranscript = "";

        for (
            let i = event.resultIndex;
            i < event.results.length;
            i++
        ) {
            const result = event.results[i];
            const transcript = result[0].transcript.trim();

            if (result.isFinal && transcript) {
                finalTranscript +=
                    (finalTranscript ? " " : "") + transcript;
            } else if (transcript) {
                interimTranscript += transcript + " ";
            }
        }

        const heardNow = (interimTranscript + " " + finalTranscript).trim();
        const busy = speechActive || requestInProgress;

        if (busy && heardNow) {
            // Ignore Protogen's own voice; interrupt on real speech.
            if (normWords(heardNow).length >= 2 && !isEcho(heardNow)) {
                interruptNow();
            } else {
                finalTranscript = "";
                return;
            }
        }

        if (interimTranscript) {
            statusText.textContent =
                "Hearing: " + interimTranscript.trim();
        }

        if (!finalTranscript.trim()) return;

        if (silenceTimer) {
            clearTimeout(silenceTimer);
        }

        silenceTimer = window.setTimeout(() => {
            const question = finalTranscript.trim();

            finalTranscript = "";
            silenceTimer = null;

            if (!question) return;

            console.log("Recognised speech:", question);

            if ((speechActive || requestInProgress) && isEcho(question)) return;

            answerQuestion(question);

        }, 1100);
    };

    activeRecognition.onerror = event => {
        console.error("Microphone error:", event.error);

        isListening = false;

        if (
            event.error === "not-allowed" ||
            event.error === "service-not-allowed"
        ) {
            autoListenEnabled = false;

            setState(
                "",
                "Microphone permission blocked. Allow microphone access in Chrome."
            );

            return;
        }

        if (event.error === "audio-capture") {
            autoListenEnabled = false;

            setState(
                "",
                "No microphone detected. Check your microphone."
            );

            return;
        }

        if (event.error === "no-speech") {
            setState("", "Still here. I'm listening...");
            scheduleListeningRestart();
            return;
        }

        if (autoListenEnabled) {
            setState("", "Reconnecting microphone...");
            scheduleListeningRestart();
        }
    };
activeRecognition.onend = () => {
    if (recognition === activeRecognition) {
        isListening = false;
    }

    if (!autoListenEnabled) return;

    // Restart recognition even during AI generation and speech.
    scheduleListeningRestart();
};
    try {
        activeRecognition.start();

    } catch (error) {
        console.error("Could not start recognition:", error);

        isListening = false;

        setState(
            "",
            "Couldn't start the microphone. Try again."
        );

    }
}

/* =========================================================
   MICROPHONE BUTTON
   First click enables continuous conversation.
   Second click disables it.
========================================================= */

function startListening() {
    if (!SpeechRecognition) {
        setState(
            "",
            "Voice recognition is unavailable. Use Chrome or Edge."
        );
        return;
    }

    if (autoListenEnabled) {
        autoListenEnabled = false;

        stopRecognition();

        setState("", "Voice listening paused.");
        return;
    }

   autoListenEnabled = true;

beginRecognition();

}

/* =========================================================
   ORB CLICK ACTIVATES MICROPHONE
========================================================= */

if (voiceButton) {
    voiceButton.addEventListener("click", startListening);
}

/* =========================================================
   START PROTOGEN
========================================================= */

window.addEventListener("load", async () => {
    if (greeting) {
        greeting.textContent = "Hello 👋";
    }

    if (!SpeechRecognition && statusText) {
        statusText.textContent =
            "Voice recognition is unavailable. Use Chrome or Edge.";
    }

    if (!speechSupported) {
        console.warn("Browser speech synthesis is unavailable.");
    }

    hideComposer();

    try {
        const response = await fetch("/api/status", {
            cache: "no-store"
        });

        const data = await readServerResponse(response);

        if (data.online) {
            console.log("PROTOGEN server connected.");
            console.log("Primary provider:", data.provider);
            console.log("Primary model:", data.model);
            console.log("Local fallback:", data.localModel);

            setState("", "Ready to help");

        } else {
            setState("", "AI connection unavailable.");
        }

    } catch (error) {
        console.error("Server connection error:", error);

        setState(
            "",
            "Cannot connect to PROTOGEN's server."
        );
    }
});

window.protogenResetChat = () => {
  stopEverything();
  chatHistory = [];
  conversation.replaceChildren();
  setState("", "Ready to help");
};

console.log("PROTOGEN AI interface initialized.");