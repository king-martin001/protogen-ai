/* PROTOGEN AI - render.js
   Turns a finished answer into nicely formatted chat content:
   headings, lists, tables, quotes, code blocks (with colours and a Copy button),
   links, plus Copy / Listen / Share buttons under each answer.

   SAFE: it only builds elements with createElement and textContent.
   It never uses innerHTML, so an answer can never run code on the page.
   Loads BEFORE script.js. script.js calls window.finishAnswer(bubble). */
(function () {
  "use strict";

  function h(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- copy / share helpers ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy") ? resolve() : reject(new Error("copy failed")); }
      catch (e) { reject(e); }
      finally { ta.remove(); }
    });
  }

  function flash(btn, message) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = message;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1600);
  }

  function actionButton(label, onClick) {
    const b = h("button", "md-btn", label);
    b.type = "button";
    b.addEventListener("click", e => { e.stopPropagation(); onClick(b); });
    return b;
  }

  function shareText(text, btn) {
    if (navigator.share) {
      return navigator.share({ title: "Protogen AI", text })
        .catch(err => { if (err && err.name !== "AbortError") flash(btn, "Share failed"); });
    }
    return copyText(text).then(() => flash(btn, "Copied to share")).catch(() => flash(btn, "Share failed"));
  }

  /* ---------- inline text: **bold**, *italic*, `code`, links ---------- */
  const INLINE_SRC = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?'"*])|(\*[^*\s][^*\n]*?\*)/.source;

  function link(url, label) {
    const a = h("a", "", label);
    a.href = url;                       // only http / https ever reach here
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.addEventListener("click", e => e.stopPropagation());
    return a;
  }

  function inline(parent, text) {
    const re = new RegExp(INLINE_SRC, "g");
    let last = 0, m;
    while ((m = re.exec(text)) !== null) {
      if (m.index > last) parent.append(text.slice(last, m.index));
      if (m[1]) {
        parent.append(h("code", "md-inline", m[1].slice(1, -1)));
      } else if (m[2]) {
        const s = h("strong"); inline(s, m[2].slice(2, -2)); parent.append(s);
      } else if (m[3]) {
        const mm = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(m[3]);
        parent.append(mm ? link(mm[2], mm[1]) : m[3]);
      } else if (m[4]) {
        parent.append(link(m[4], m[4]));
      } else if (m[5]) {
        const e = h("em"); inline(e, m[5].slice(1, -1)); parent.append(e);
      }
      last = re.lastIndex;
    }
    if (last < text.length) parent.append(text.slice(last));
  }

  /* ---------- code colouring (small, built in, no libraries) ---------- */
  const HASH_LANGS = new Set(["python", "py", "bash", "sh", "shell", "zsh", "powershell", "ps1", "yaml", "yml", "ruby", "rb", "toml", "ini", "r", "perl", "dockerfile", "makefile"]);
  const DASH_LANGS = new Set(["sql", "lua", "haskell"]);
  const MARKUP_LANGS = new Set(["html", "xml", "svg", "css", "scss", "markdown", "md", "diff", "csv"]);
  const PLAIN_LANGS = new Set(["text", "txt", "plaintext", "output", "console"]);
  const KEYWORDS = new Set((
    "break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield async await " +
    "def elif lambda None True False and or not is pass raise global nonlocal with as del except print self " +
    "null true false undefined int float double char string bool boolean long short byte public private protected package interface enum struct fn mut impl use pub match loop mod trait where type " +
    "SELECT FROM WHERE INSERT INTO UPDATE DELETE JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER LIMIT CREATE TABLE VALUES SET AND OR NOT NULL " +
    "echo fi then done elif function npm node cd"
  ).split(/\s+/));

  const R_BLOCK = /\/\*[\s\S]*?\*\//.source;
  const R_HTML = /<!--[\s\S]*?-->/.source;
  const R_SLASH = /\/\/[^\n]*/.source;
  const R_HASH = /#[^\n]*/.source;
  const R_DASH = /--[^\n]*/.source;
  const R_STR = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/.source;

  function highlight(codeEl, code, lang) {
    if (code.length > 20000 || PLAIN_LANGS.has(lang)) { codeEl.textContent = code; return; }
    const markup = MARKUP_LANGS.has(lang);
    const comments = [R_BLOCK];
    if (markup) comments.push(R_HTML);
    if (HASH_LANGS.has(lang)) comments.push(R_HASH);
    if (DASH_LANGS.has(lang)) comments.push(R_DASH);
    if (!markup && !HASH_LANGS.has(lang) && !DASH_LANGS.has(lang)) comments.push(R_SLASH);

    const re = new RegExp(
      "(" + comments.join("|") + ")|(" + R_STR + ")|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b[A-Za-z_$][\\w$]*\\b)", "g");

    const frag = document.createDocumentFragment();
    let last = 0, m;
    while ((m = re.exec(code)) !== null) {
      let cls = "";
      if (m[1]) cls = "tok-c";
      else if (m[2]) cls = "tok-s";
      else if (m[3]) cls = "tok-n";
      else if (m[4] && !markup && KEYWORDS.has(m[4])) cls = "tok-k";
      if (!cls) continue;
      if (m.index > last) frag.append(code.slice(last, m.index));
      frag.append(h("span", cls, m[0]));
      last = re.lastIndex;
      if (m[0].length === 0) re.lastIndex++;
    }
    if (last < code.length) frag.append(code.slice(last));
    codeEl.append(frag);
  }

  function codeBlock(lang, code) {
    const wrap = h("div", "md-code");
    const head = h("div", "md-code-head");
    head.append(
      h("span", "md-lang", lang || "code"),
      actionButton("Copy code", b => copyText(code).then(() => flash(b, "Copied")).catch(() => flash(b, "Copy failed")))
    );
    const pre = h("pre");
    const c = h("code");
    highlight(c, code, lang);
    pre.append(c);
    wrap.append(head, pre);
    return wrap;
  }

  /* ---------- images (https only, checked) ---------- */
  const RE_IMG = /^\s*!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)\s*$/;

  function safeImageUrl(u) {
    if (u.length > 2000) return null;
    let x;
    try { x = new URL(u); } catch (e) { return null; }
    if (x.protocol !== "https:" || x.username || x.password) return null;
    const host = x.hostname.toLowerCase();
    if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.startsWith("[")) return null;
    if (/^(0|10|127)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
    return x.href;
  }

  function imageBlock(url, alt) {
    const safe = safeImageUrl(url);
    if (!safe) return null;
    const fig = h("figure", "md-figure");
    const a = link(safe, "");
    const img = document.createElement("img");
    img.alt = alt || "Image";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      const fail = h("div", "md-img-fail", "This image couldn't load. ");
      fail.append(link(safe, "Open image"));
      fig.replaceChildren(fail);
    });
    img.src = safe;
    a.append(img);
    fig.append(a);
    if (alt) fig.append(h("figcaption", "", alt));
    return fig;
  }

  /* ---------- charts: JSON in a ```chart block -> SVG (no libraries) ---------- */
  const SVG_NS = "http://www.w3.org/2000/svg";
  const PALETTE = ["#ffb347", "#4fd8ff", "#ff7a1a", "#2f6bff", "#9be59b", "#ff9a7a"];
  const fmtNum = n => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, notation: "compact" }).format(n);

  function sv(tag, attrs, text) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const k in attrs) n.setAttribute(k, String(attrs[k]));
    if (text != null) n.textContent = text;
    return n;
  }

  function parseChart(src) {
    let d;
    try { d = JSON.parse(src); } catch (e) { return null; }
    if (!d || typeof d !== "object" || !["bar", "line", "pie"].includes(d.type)) return null;
    if (!Array.isArray(d.labels) || d.labels.length < 1 || d.labels.length > 12) return null;
    const labels = d.labels.map(x => String(x).slice(0, 24));
    let series = Array.isArray(d.series) ? d.series : Array.isArray(d.values) ? [{ name: "", values: d.values }] : null;
    if (!series || series.length < 1 || series.length > 4) return null;
    series = series.map(x => ({
      name: String((x && x.name) || "").slice(0, 24),
      values: x && Array.isArray(x.values) ? x.values.map(v => (typeof v === "number" ? v : NaN)) : []
    }));
    for (const s of series) {
      if (s.values.length !== labels.length || s.values.some(v => !Number.isFinite(v))) return null;
    }
    if (d.type === "pie" && (series.length !== 1 || series[0].values.some(v => v < 0) || !series[0].values.some(v => v > 0))) return null;
    return { type: d.type, title: String(d.title || "").slice(0, 80), unit: String(d.unit || "").slice(0, 8), labels, series };
  }

  function legend(items) {
    const ul = h("ul", "chart-legend");
    items.forEach(it => {
      const li = h("li");
      const sw = h("i"); sw.style.background = it.color;
      li.append(sw, it.text);
      ul.append(li);
    });
    return ul;
  }

  function chartBlock(spec) {
    const wrap = h("div", "md-chart " + spec.type);
    if (spec.title) wrap.append(h("div", "md-chart-title", spec.title));
    const all = spec.series.flatMap(s => s.values);
    const unit = spec.unit;

    if (spec.type === "pie") {
      const vals = spec.series[0].values, total = vals.reduce((a, b) => a + b, 0);
      const svg = sv("svg", { viewBox: "0 0 200 200", role: "img", "aria-label": spec.title || "Pie chart" });
      const cx = 100, cy = 100, r = 90;
      let a0 = -Math.PI / 2;
      vals.forEach((v, i) => {
        if (v <= 0) return;
        const frac = v / total, a1 = a0 + frac * 2 * Math.PI, color = PALETTE[i % PALETTE.length];
        const tip = spec.labels[i] + ": " + fmtNum(v) + unit + " (" + Math.round(frac * 100) + "%)";
        let node;
        if (frac >= 0.9999) {
          node = sv("circle", { cx, cy, r, fill: color });
        } else {
          const p = ang => [(cx + r * Math.cos(ang)).toFixed(2), (cy + r * Math.sin(ang)).toFixed(2)];
          const [x0, y0] = p(a0), [x1, y1] = p(a1);
          node = sv("path", { d: `M${cx} ${cy} L${x0} ${y0} A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${x1} ${y1} Z`, fill: color });
        }
        node.setAttribute("stroke", "rgba(0,0,0,.25)");
        node.append(sv("title", {}, tip));
        svg.append(node);
        a0 = a1;
      });
      wrap.append(svg, legend(vals.map((v, i) => ({
        color: PALETTE[i % PALETTE.length],
        text: spec.labels[i] + " — " + fmtNum(v) + unit + " (" + Math.round(v / total * 100) + "%)"
      }))));
      return wrap;
    }

    const W = 360, H = 220, L = 44, R = 12, T = 12, B = 34;
    const lo = Math.min(0, ...all);
    let hi = Math.max(0, ...all);
    if (hi === lo) hi = lo + 1;
    const pw = W - L - R, ph = H - T - B;
    const Y = v => T + ph - (v - lo) / (hi - lo) * ph;
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": spec.title || spec.type + " chart" });

    for (let t = 0; t <= 4; t++) {
      const v = lo + (hi - lo) * t / 4, y = Y(v).toFixed(1);
      svg.append(sv("line", { x1: L, x2: W - R, y1: y, y2: y, class: "chart-grid" }));
      svg.append(sv("text", { x: L - 6, y: Number(y) + 3.5, "text-anchor": "end", class: "chart-axis" }, fmtNum(v) + unit));
    }
    const n = spec.labels.length, slot = pw / n, every = Math.ceil(n / 6);
    spec.labels.forEach((lab, i) => {
      if (i % every) return;
      const t = sv("text", { x: (L + slot * (i + .5)).toFixed(1), y: H - 12, "text-anchor": "middle", class: "chart-axis" }, lab.length > 9 ? lab.slice(0, 8) + "…" : lab);
      t.append(sv("title", {}, lab));
      svg.append(t);
    });

    if (spec.type === "bar") {
      const k = spec.series.length, bw = Math.min(34, slot * .76 / k);
      spec.series.forEach((s, si) => s.values.forEach((v, i) => {
        const x = L + slot * i + (slot - bw * k) / 2 + bw * si;
        const y1 = Y(Math.max(v, 0)), y2 = Y(Math.min(v, 0));
        const bar = sv("rect", { x: x.toFixed(1), y: y1.toFixed(1), width: (bw - 2).toFixed(1), height: Math.max(1, y2 - y1).toFixed(1), rx: 3, fill: PALETTE[si % PALETTE.length] });
        bar.append(sv("title", {}, spec.labels[i] + ": " + fmtNum(v) + unit));
        svg.append(bar);
      }));
    } else {
      spec.series.forEach((s, si) => {
        const color = PALETTE[si % PALETTE.length];
        const pts = s.values.map((v, i) => [(L + slot * (i + .5)).toFixed(1), Y(v).toFixed(1)]);
        svg.append(sv("polyline", { points: pts.map(p => p.join(",")).join(" "), fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        pts.forEach((p, i) => {
          const dot = sv("circle", { cx: p[0], cy: p[1], r: 3.5, fill: color });
          dot.append(sv("title", {}, spec.labels[i] + ": " + fmtNum(s.values[i]) + unit));
          svg.append(dot);
        });
      });
    }
    wrap.append(svg);
    if (spec.series.some(s => s.name)) {
      wrap.append(legend(spec.series.map((s, i) => ({ color: PALETTE[i % PALETTE.length], text: s.name || "Series " + (i + 1) }))));
    }
    return wrap;
  }

  /* ---------- block parser ---------- */
  const RE_FENCE = /^\s*```\s*([\w+#.-]*)\s*$/;
  const RE_FENCE_END = /^\s*```\s*$/;
  const RE_HEAD = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/;
  const RE_HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const RE_LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const RE_QUOTE = /^\s{0,3}>\s?(.*)$/;
  const RE_TSEP = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

  const indentOf = s => s.match(/^\s*/)[0].replace(/\t/g, "  ").length;
  const isTableStart = (lines, i) =>
    lines[i].includes("|") && i + 1 < lines.length && lines[i + 1].includes("-") && RE_TSEP.test(lines[i + 1]);
  const startsBlock = (lines, i) =>
    RE_FENCE.test(lines[i]) || RE_HEAD.test(lines[i]) || RE_HR.test(lines[i]) ||
    RE_LIST.test(lines[i]) || RE_QUOTE.test(lines[i]) || RE_IMG.test(lines[i]) || isTableStart(lines, i);

  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    return s.split("|").map(c => c.trim());
  }

  function table(parent, lines, i) {
    const head = splitRow(lines[i]);
    const aligns = splitRow(lines[i + 1]).map(c =>
      c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : "");
    i += 2;
    const rows = [];
    while (i < lines.length && lines[i].trim() && lines[i].includes("|")) rows.push(splitRow(lines[i++]));

    const wrap = h("div", "md-table-wrap");
    const t = h("table");
    const thead = h("thead"), trh = h("tr");
    head.forEach((cell, idx) => {
      const th = h("th"); inline(th, cell);
      if (aligns[idx]) th.style.textAlign = aligns[idx];
      trh.append(th);
    });
    thead.append(trh);
    const tbody = h("tbody");
    rows.forEach(r => {
      const tr = h("tr");
      for (let c = 0; c < head.length; c++) {
        const td = h("td"); inline(td, r[c] || "");
        if (aligns[c]) td.style.textAlign = aligns[c];
        tr.append(td);
      }
      tbody.append(tr);
    });
    t.append(thead, tbody);
    wrap.append(t);
    parent.append(wrap);
    return i;
  }

  function list(parent, lines, start) {
    const first = RE_LIST.exec(lines[start]);
    const ordered = /\d/.test(first[2]);
    const baseIndent = indentOf(first[1]);
    const el = h(ordered ? "ol" : "ul");
    if (ordered) { const n = parseInt(first[2], 10); if (n > 1) el.start = n; }

    let i = start;
    while (i < lines.length) {
      const m = RE_LIST.exec(lines[i]);
      if (!m || indentOf(m[1]) !== baseIndent || /\d/.test(m[2]) !== ordered) break;
      i++;

      const kids = [];
      while (i < lines.length) {
        const ln = lines[i];
        if (!ln.trim()) {
          if (i + 1 < lines.length && lines[i + 1].trim() && indentOf(lines[i + 1]) > baseIndent) { kids.push(""); i++; continue; }
          break;
        }
        if (indentOf(ln) > baseIndent) { kids.push(ln); i++; continue; }
        break;
      }
      const minIndent = kids.filter(k => k.trim()).reduce((a, k) => Math.min(a, indentOf(k)), 999);
      const dedented = kids.map(k => (k.trim() ? k.replace(/\t/g, "  ").slice(Math.min(minIndent, k.length)) : ""));

      const li = h("li");
      blocks(li, [m[3], ...dedented]);
      el.append(li);
    }
    parent.append(el);
    return i;
  }

  function blocks(parent, lines) {
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      let m = RE_FENCE.exec(line);
      if (m) {
        const lang = m[1].toLowerCase();
        const code = [];
        i++;
        while (i < lines.length && !RE_FENCE_END.test(lines[i])) code.push(lines[i++]);
        i++;
        if (lang === "chart") {
          const spec = parseChart(code.join("\n"));
          if (spec) { parent.append(chartBlock(spec)); continue; }
        }
        parent.append(codeBlock(lang, code.join("\n")));
        continue;
      }
      if ((m = RE_IMG.exec(line))) {
        const fig = imageBlock(m[2], m[1]);
        if (fig) { parent.append(fig); i++; continue; }
      }
      if ((m = RE_HEAD.exec(line))) {
        const hd = h(m[1].length <= 2 ? "h3" : "h4", "md-h");
        inline(hd, m[2]);
        parent.append(hd);
        i++;
        continue;
      }
      if (RE_HR.test(line)) { parent.append(h("hr")); i++; continue; }
      if (isTableStart(lines, i)) { i = table(parent, lines, i); continue; }
      if (RE_QUOTE.test(line)) {
        const q = [];
        while (i < lines.length && (m = RE_QUOTE.exec(lines[i]))) { q.push(m[1]); i++; }
        const bq = h("blockquote");
        blocks(bq, q);
        parent.append(bq);
        continue;
      }
      if (RE_LIST.test(line)) { i = list(parent, lines, i); continue; }

      const para = [lines[i++]];
      while (i < lines.length && lines[i].trim() && !startsBlock(lines, i)) para.push(lines[i++]);
      const p = h("p");
      inline(p, para.join("\n"));
      parent.append(p);
    }
  }

  function renderMarkdown(el, text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const frag = document.createDocumentFragment();
    blocks(frag, lines);
    el.replaceChildren(frag);          // swap in one step, so a problem never leaves half an answer
  }

  /* ---------- Copy / Listen / Share row ---------- */
  function addActions(bubble, raw) {
    const row = h("div", "md-actions");
    row.append(
      actionButton("Copy", b => copyText(raw).then(() => flash(b, "Copied")).catch(() => flash(b, "Copy failed"))),
      actionButton("Listen", () => {
        const spoken = bubble.dataset.completeAnswer;
        if (typeof speak === "function" && spoken) {
          Promise.resolve(speak(spoken, bubble)).then(() => window.finishAnswer(bubble));
        }
      }),
      actionButton("Share", b => shareText(raw, b))
    );
    bubble.append(row);
  }

  /* Called by script.js when an answer is finished (and again after a replay). */
  window.finishAnswer = function (bubble) {
    try {
      const raw = bubble && bubble.dataset && bubble.dataset.rawAnswer;
      if (!raw || !bubble.isConnected) return;
      renderMarkdown(bubble, raw);
      bubble.classList.add("md");
      addActions(bubble, raw);
      const convo = document.getElementById("conversation");
      if (convo) convo.scrollTop = convo.scrollHeight;
    } catch (err) {
      console.warn("Protogen formatting skipped:", err);
    }
  };

  window.ProtogenRender = Object.freeze({ renderMarkdown });
})();