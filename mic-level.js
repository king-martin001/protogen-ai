/* PROTOGEN AI - mic-level.js
   Shows a clear "Microphone on" badge and makes the orb glow with your real voice level
   while Protogen is listening. Asks the browser for echo cancellation, noise suppression
   and auto gain. Nothing is recorded or sent anywhere: the sound is only measured, live,
   and the microphone is released as soon as listening stops.
   Honest note: Chrome's built-in speech recognition does its own listening, so this
   does NOT change how well words are recognised. It is an indicator, not a filter. */
(function () {
  "use strict";
  const assistant = document.getElementById("assistant");
  if (!assistant || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;

  const badge = document.createElement("div");
  badge.className = "mic-live";
  badge.setAttribute("role", "status");
  badge.innerHTML = "<i></i><span>Microphone on</span>";
  document.body.appendChild(badge);

  let stream = null, ctx = null, raf = 0, starting = false, frame = 0;
  const root = document.documentElement;

  async function start() {
    if (stream || starting) return;
    starting = true;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      if (!assistant.classList.contains("listening")) { s.getTracks().forEach(t => t.stop()); return; }
      stream = s;
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      badge.classList.add("on");
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (++frame % 3) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
        root.style.setProperty("--mic-level", Math.min(1, Math.sqrt(sum / data.length) * 4).toFixed(2));
      };
      loop();
    } catch (e) {
      /* permission denied or no microphone: speech recognition shows its own message */
    } finally { starting = false; }
  }

  function stop() {
    cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach(t => t.stop());
    if (ctx) ctx.close().catch(() => {});
    stream = null; ctx = null;
    badge.classList.remove("on");
    root.style.setProperty("--mic-level", "0");
  }

  new MutationObserver(() => { assistant.classList.contains("listening") ? start() : stop(); })
    .observe(assistant, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("pagehide", stop);
})();