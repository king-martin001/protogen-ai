/* PROTOGEN AI - mic.js
   Live microphone level bars + clear microphone error messages.
   It only MEASURES loudness. It never records, saves or uploads sound.
   The meter stream asks the browser for noise suppression, echo cancellation
   and auto gain. (The browser's speech recognition uses its own microphone
   stream, so this does not change how well it hears you.)
   Loads AFTER app.js. */
(() => {
  "use strict";
  const assistant = document.getElementById("assistant");
  if (!assistant) return;

  let stream = null, ctx = null, raf = 0, starting = false, wanted = false, stopTimer = 0, warned = false;

  const meter = document.createElement("div");
  meter.className = "mic-meter";
  meter.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 7; i++) meter.append(document.createElement("i"));
  const title = document.getElementById("listenTitle");
  if (title) title.after(meter);
  const bars = [...meter.children];

  const msg = document.createElement("div");
  msg.className = "mic-msg";
  msg.setAttribute("role", "status");
  document.body.append(msg);
  let msgTimer = 0;
  function say(text) {
    msg.textContent = text;
    msg.classList.add("show");
    clearTimeout(msgTimer);
    msgTimer = setTimeout(() => msg.classList.remove("show"), 7000);
  }

  function explain(err) {
    switch (err && err.name) {
      case "NotAllowedError":
      case "SecurityError":
        return "The microphone is blocked. Tap the lock icon next to the web address, allow the microphone, then tap the orb again.";
      case "NotFoundError":
      case "OverconstrainedError":
        return "No microphone was found. Plug one in or check your device settings.";
      case "NotReadableError":
      case "AbortError":
        return "Another app is using the microphone. Close it and try again.";
      default:
        return "The microphone could not start. Please try again.";
    }
  }

  function setBars(level, t) {
    bars.forEach((b, i) => {
      const wobble = .45 + .55 * Math.abs(Math.sin(t / 130 + i * 1.3));
      b.style.transform = "scaleY(" + (.12 + Math.min(1, level * wobble * 1.15)).toFixed(2) + ")";
    });
    assistant.style.setProperty("--mic-level", level.toFixed(2));
  }

  async function start() {
    if (stream || starting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!warned) { warned = true; say("This browser can't use the microphone here. Use Chrome or Edge on https or localhost."); }
      return;
    }
    starting = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      if (!wanted) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      s.getAudioTracks()[0].addEventListener("ended", stop);
      const loop = now => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const x = (data[i] - 128) / 128; sum += x * x; }
        setBars(Math.min(1, Math.sqrt(sum / data.length) * 5), now);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    } catch (err) {
      if (!warned) { warned = true; say(explain(err)); }
    } finally {
      starting = false;
    }
  }

  function stop() {
    cancelAnimationFrame(raf); raf = 0;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    if (ctx) { ctx.close().catch(() => {}); ctx = null; }
    setBars(0, 0);
  }

  function sync() {
    wanted = assistant.classList.contains("listening") && !document.hidden;
    clearTimeout(stopTimer);
    if (wanted) start();
    else stopTimer = setTimeout(() => { if (!wanted) stop(); }, 600); // short wait: listening restarts often
  }

  new MutationObserver(sync).observe(assistant, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", sync);
  window.addEventListener("pagehide", stop);
  // If the user taps the orb again after an error, allow a fresh message.
  document.getElementById("voiceButton")?.addEventListener("click", () => { warned = false; });
})();