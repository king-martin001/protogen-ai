"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const {
  createAI, tryArithmetic, needsInternetSearch,
  normalizeHistory, buildSearchQuery, reasoningProfile, cleanAnswer
} = require("./ai-core");

/* ---------------- harness ---------------- */
const silent = { log() {}, error() {} };
const listen = (srv) => new Promise(r => srv.listen(0, "127.0.0.1", () => r(srv.address().port)));

function sse(res, obj) { res.write(`data: ${JSON.stringify(obj)}\n\n`); }
const tok = (t) => ({ choices: [{ delta: { content: t } }] });

// Mock providers: behaviours are swapped per test.
const mock = { groq: null, ollama: null, groqHits: 0, ollamaHits: 0, groqBodies: [], ollamaBodies: [], groqClosed: 0 };
function readBody(req) { return new Promise(r => { let b = ""; req.on("data", c => b += c); req.on("end", () => r(JSON.parse(b || "{}"))); }); }

const mockServer = http.createServer(async (req, res) => {
  const body = await readBody(req);
  if (req.url === "/groq") {
    mock.groqHits++; mock.groqBodies.push(body);
    res.on("close", () => { if (!res.writableEnded) mock.groqClosed++; });
    return mock.groq(req, res, body);
  }
  if (req.url === "/api/chat") {
    mock.ollamaHits++; mock.ollamaBodies.push(body);
    return mock.ollama(req, res, body);
  }
  res.statusCode = 404; res.end();
});

const okGroq = (parts) => (req, res) => {
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  for (const p of parts) sse(res, tok(p));
  res.write("data: [DONE]\n\n"); res.end();
};
const okOllama = (parts) => (req, res) => {
  res.writeHead(200, { "Content-Type": "application/x-ndjson" });
  for (const p of parts) res.write(JSON.stringify({ message: { content: p }, done: false }) + "\n");
  res.write(JSON.stringify({ done: true }) + "\n"); res.end();
};

let mockPort, appServers = [];
test.before(async () => { mockPort = await listen(mockServer); });
test.after(() => { mockServer.close(); appServers.forEach(s => s.close()); });
test.beforeEach(() => {
  mock.groqHits = 0; mock.ollamaHits = 0; mock.groqBodies = []; mock.ollamaBodies = []; mock.groqClosed = 0;
  mock.groq = okGroq(["Hello", " there."]);
  mock.ollama = okOllama(["Local", " answer."]);
});

function makeAI(extra = {}) {
  return createAI({
    groqKey: "test-key", groqModel: "openai/gpt-oss-20b",
    ollamaUrl: `http://127.0.0.1:${mockPort}`, ollamaModel: "qwen2.5:3b",
    groqUrl: `http://127.0.0.1:${mockPort}/groq`,
    systemPrompt: "SYS", log: silent,
    timeouts: { groqFirstByte: 400, groqIdle: 400, ollamaFirstByte: 2000, ollamaIdle: 1000, tavily: 300 },
    ...extra
  });
}

async function serve(handler) {
  const srv = http.createServer(async (req, res) => {
    req.body = await readBody(req);
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); return res; };
    handler(req, res);
  });
  appServers.push(srv);
  return `http://127.0.0.1:${await listen(srv)}`;
}

async function stream(base, body, signal) {
  const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  const text = await r.text();
  const events = text.split("\n").filter(Boolean).map(l => JSON.parse(l));
  return { status: r.status, events, text };
}
const tokensOf = (ev) => ev.filter(e => e.type === "token").map(e => e.text).join("");
const done = (ev) => ev.find(e => e.type === "done");

/* ---------------- unit: arithmetic ---------------- */
test("arithmetic: exact answers", () => {
  assert.equal(tryArithmetic("what is 345 * 12 + 7?"), "345 times 12 plus 7 equals 4,147.");
  assert.equal(tryArithmetic("2+2"), "2 plus 2 equals 4.");
  assert.equal(tryArithmetic("(3 + 4) * 5"), "(3 plus 4) times 5 equals 35.");
  assert.equal(tryArithmetic("2^10"), "2 to the power of 10 equals 1,024.");
  assert.equal(tryArithmetic("10 / 4"), "10 divided by 4 equals 2.5.");
  assert.equal(tryArithmetic("0.1 + 0.2"), "0.1 plus 0.2 equals 0.3.");
  assert.equal(tryArithmetic("12 x 12"), "12 times 12 equals 144.");
  assert.equal(tryArithmetic("-5 + 3"), "minus 5 plus 3 equals -2.");
});
test("arithmetic: leaves non-math and edge cases to the model", () => {
  for (const m of ["hello", "2024", "555-1234", "2024-05-01", "2024/05/01", "5 / 0",
    "what is the capital of France", "15% of 200", "1e999 * 1e999", "((((((((((((((((((((((1))))))))))))))))))))))+1",
    "explain 2 + 2 to me", "x + 2", ""]) {
    assert.equal(tryArithmetic(m), null, `should not shortcut: ${m}`);
  }
});

/* ---------------- unit: search gating ---------------- */
test("search gating: searches when live data is needed", () => {
  for (const m of ["what's the weather in Nairobi", "latest news on Kenya", "who won the match last night? scores",
    "bitcoin price", "search for best laptops", "what is the current CEO of Google", "price of a Toyota Corolla",
    "how much does a Toyota Corolla cost", "what happened in 2026", "premier league standings", "news today"]) {
    assert.equal(needsInternetSearch(m), true, m);
  }
});
test("search gating: skips ordinary chat, maths, definitions", () => {
  for (const m of ["hi", "how are you today?", "what does cost mean", "explain electric current",
    "what is 25 * 4", "write me a poem about the sea", "what should I do today", "what are the results of this equation: 2x=4",
    "tell me a joke", "why is the sky blue"]) {
    assert.equal(needsInternetSearch(m), false, m);
  }
});

/* ---------------- unit: history, query, profile ---------------- */
test("history: accepts content AND text, maps model->assistant, drops junk", () => {
  const h = normalizeHistory([
    { role: "user", content: "a" }, { role: "assistant", content: "b" },
    { role: "model", text: "c" }, { role: "system", content: "x" }, null, { role: "user", content: "  " }, { role: "user" }
  ]);
  assert.deepEqual(h, [
    { role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "assistant", content: "c" }
  ]);
});
test("history: character budget keeps newest turns", () => {
  const big = "z".repeat(3000);
  const h = normalizeHistory(Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: big + i })));
  assert.ok(h.length <= 4 && h.length >= 1);
  assert.ok(h[h.length - 1].content.endsWith("9"));
});
test("search query: follow-ups get context, long messages truncated under 400", () => {
  assert.equal(buildSearchQuery("what about tomorrow?", [{ role: "user", content: "weather in Nairobi" }]),
    "weather in Nairobi what about tomorrow?");
  assert.equal(buildSearchQuery("a ".repeat(500), []).length <= 380, true);
  assert.equal(buildSearchQuery("latest news on the Kenyan economy this week please", [{ role: "user", content: "x" }]),
    "latest news on the Kenyan economy this week please");
});
test("reasoning profile: math/code get more reasoning, chat stays fast", () => {
  assert.equal(reasoningProfile("solve 3x + 5 = 20").effort, "medium");
  assert.equal(reasoningProfile("debug this python function").effort, "medium");
  assert.equal(reasoningProfile("tell me a joke").effort, "low");
  assert.ok(reasoningProfile("solve 3x + 5 = 20").temperature < reasoningProfile("hi").temperature);
});
test("cleanAnswer strips LaTeX markers", () => {
  assert.equal(cleanAnswer("\\(5 \\times 3\\) \\approx 15"), "5 times 3 approximately 15");
});

/* ---------------- integration: streaming + context ---------------- */
test("stream: Groq tokens stream, history reaches the model, date is injected", async () => {
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, {
    message: "and what is its population?",
    history: [{ role: "user", content: "Tell me about Kenya" }, { role: "assistant", content: "Kenya is in East Africa." }]
  });
  assert.equal(tokensOf(r.events), "Hello there.");
  assert.equal(done(r.events).provider, "Groq");
  assert.equal(done(r.events).answer, "Hello there.");
  const sent = mock.groqBodies[0];
  const roles = sent.messages.map(m => m.role);
  assert.deepEqual(roles, ["system", "user", "assistant", "user"]);
  assert.equal(sent.messages[1].content, "Tell me about Kenya");
  assert.match(sent.messages[0].content, /Today's date is/);
  assert.equal(sent.stream, true);
  assert.equal(sent.reasoning_effort, "low");
});
test("stream: math question raises reasoning effort and lowers temperature", async () => {
  const base = await serve(makeAI().streamHandler);
  await stream(base, { message: "solve 3x + 5 = 20 for x" });
  assert.equal(mock.groqBodies[0].reasoning_effort, "medium");
  assert.equal(mock.groqBodies[0].temperature, 0.3);
});
test("stream: reasoning_effort is not sent to non-gpt-oss models", async () => {
  const base = await serve(makeAI({ groqModel: "llama-3.3-70b-versatile" }).streamHandler);
  await stream(base, { message: "hi there friend" });
  assert.equal("reasoning_effort" in mock.groqBodies[0], false);
});
test("stream: exact arithmetic never touches a provider", async () => {
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, { message: "what is 345 * 12 + 7?" });
  assert.equal(done(r.events).answer, "345 times 12 plus 7 equals 4,147.");
  assert.equal(mock.groqHits + mock.ollamaHits, 0);
});
test("stream: malformed SSE lines are ignored", async () => {
  mock.groq = (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: {not json}\n\n"); sse(res, tok("Good")); res.write(": keepalive\n\n"); sse(res, tok(" answer.")); res.write("data: [DONE]\n\n"); res.end();
  };
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(done(r.events).answer, "Good answer.");
});
test("stream: SSE event split across TCP chunks is reassembled", async () => {
  mock.groq = async (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const line = `data: ${JSON.stringify(tok("Split"))}\n\n`;
    res.write(line.slice(0, 10)); await new Promise(r => setTimeout(r, 30)); res.write(line.slice(10));
    res.write("data: [DONE]\n\n"); res.end();
  };
  const base = await serve(makeAI().streamHandler);
  assert.equal(done((await stream(base, { message: "hello friend" })).events).answer, "Split");
});

/* ---------------- integration: fallback ---------------- */
test("fallback: Groq 429 -> Ollama streams; circuit breaker skips Groq next time", async () => {
  mock.groq = (req, res) => { res.writeHead(429, { "retry-after": "30", "Content-Type": "application/json" }); res.end('{"error":{"message":"rate"}}'); };
  const ai = makeAI();
  const base = await serve(ai.streamHandler);
  const r1 = await stream(base, { message: "hello friend" });
  assert.equal(done(r1.events).provider, "Ollama");
  assert.equal(done(r1.events).fallback, true);
  assert.equal(tokensOf(r1.events), "Local answer.");
  assert.equal(mock.ollamaBodies[0].stream, true);
  assert.equal(mock.ollamaBodies[0].keep_alive, "30m");
  assert.equal(mock.ollamaBodies[0].options.num_ctx, 8192);
  assert.equal(mock.groqHits, 1);
  const r2 = await stream(base, { message: "hello again friend" });
  assert.equal(done(r2.events).provider, "Ollama");
  assert.equal(mock.groqHits, 1, "Groq must not be retried while paused");
});
test("fallback: Groq 400 is request-specific and does not pause Groq", async () => {
  mock.groq = (req, res) => { res.writeHead(400); res.end('{"error":{"message":"bad"}}'); };
  const base = await serve(makeAI().streamHandler);
  await stream(base, { message: "hello friend" });
  await stream(base, { message: "hello again friend" });
  assert.equal(mock.groqHits, 2);
});
test("fallback: Groq empty answer (reasoning only) -> Ollama", async () => {
  mock.groq = (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    sse(res, { choices: [{ delta: { reasoning: "thinking" } }] });
    sse(res, { choices: [{ delta: {}, finish_reason: "length" }] });
    res.write("data: [DONE]\n\n"); res.end();
  };
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(done(r.events).provider, "Ollama");
  assert.equal(r.events.filter(e => e.type === "meta").length, 1);
});
test("fallback: Groq silent hang hits first-byte timeout -> Ollama", async () => {
  mock.groq = () => {}; // never responds
  const t0 = Date.now();
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(done(r.events).provider, "Ollama");
  assert.ok(Date.now() - t0 < 3000);
});
test("fallback: no Groq key -> Ollama directly", async () => {
  const base = await serve(makeAI({ groqKey: "" }).streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(done(r.events).provider, "Ollama");
  assert.equal(mock.groqHits, 0);
});
test("fallback: Groq dies mid-answer -> clean error event, providers never mixed", async () => {
  mock.groq = (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    sse(res, tok("Half an"));
    setTimeout(() => res.destroy(), 30);
  };
  const base = await serve(makeAI().streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(r.events.at(-1).type, "error");
  assert.match(r.events.at(-1).error, /interrupted/i);
  assert.equal(mock.ollamaHits, 0);
  assert.equal(done(r.events), undefined);
});
test("fallback: both providers down -> error event (stream) and 503 JSON (chat)", async () => {
  mock.groq = (req, res) => { res.writeHead(500); res.end("boom"); };
  mock.ollama = (req, res) => { res.writeHead(500); res.end("down"); };
  const ai = makeAI();
  const r = await stream(await serve(ai.streamHandler), { message: "hello friend" });
  assert.equal(r.events.at(-1).type, "error");
  assert.ok(r.events.at(-1).error && r.events.at(-1).details);
  const c = await fetch(await serve(makeAI().chatHandler), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "hello friend" }) });
  assert.equal(c.status, 503);
  assert.ok((await c.json()).error);
});
test("fallback: Ollama empty answer is reported, not shown as success", async () => {
  mock.ollama = okOllama([]);
  const base = await serve(makeAI({ groqKey: "" }).streamHandler);
  const r = await stream(base, { message: "hello friend" });
  assert.equal(r.events.at(-1).type, "error");
});

/* ---------------- integration: client abort ---------------- */
test("abort: client disconnect cancels the upstream Groq request", async () => {
  mock.groq = (req, res) => {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    sse(res, tok("start"));
    const iv = setInterval(() => sse(res, tok(" more")), 20);
    res.on("close", () => clearInterval(iv));
  };
  const base = await serve(makeAI({ timeouts: { groqIdle: 5000, groqFirstByte: 5000, groqTotal: 5000 } }).streamHandler);
  const ac = new AbortController();
  const p = fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "hello friend" }), signal: ac.signal }).then(r => r.text()).catch(() => "aborted");
  await new Promise(r => setTimeout(r, 150));
  ac.abort();
  await p;
  await new Promise(r => setTimeout(r, 200));
  assert.equal(mock.groqClosed, 1, "upstream connection should have been closed");
});

/* ---------------- integration: non-stream + validation ---------------- */
test("chat (non-stream): JSON contract preserved", async () => {
  const c = await fetch(await serve(makeAI().chatHandler), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "hello friend" }) });
  const j = await c.json();
  assert.deepEqual(Object.keys(j).sort(), ["answer", "model", "provider", "searchedInternet", "sources"]);
  assert.equal(j.answer, "Hello there.");
});
test("validation: empty and oversized messages -> 400 JSON", async () => {
  const base = await serve(makeAI().streamHandler);
  for (const message of ["   ", "x".repeat(20001), 123]) {
    const r = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
    assert.equal(r.status, 400);
    assert.ok((await r.json()).error);
  }
});

/* ---------------- integration: Tavily (fake client) ---------------- */
function fakeTavily(impl) {
  const calls = [];
  return { calls, search: async (q, o) => { calls.push({ q, o }); return impl(q, o); } };
}
const tavilyOK = () => ({
  answer: "Sunny.",
  results: [{ title: "Met", url: "https://m.example", content: "x".repeat(5000), publishedDate: "2026-11-21" }]
});

test("tavily: context + sources reach the model and the done event; content is trimmed", async () => {
  const tv = fakeTavily(tavilyOK);
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  const r = await stream(base, { message: "what's the weather in Nairobi" });
  assert.equal(done(r.events).searchedInternet, true);
  assert.equal(done(r.events).sources[0].url, "https://m.example");
  assert.ok(r.events.some(e => e.type === "status" && e.status === "searching"));
  const ctx = mock.groqBodies[0].messages[1].content;
  assert.match(ctx, /LIVE WEB SEARCH RESULTS/);
  assert.ok(ctx.length < 2000, "search context must be trimmed");
  assert.equal(tv.calls[0].o.maxResults, 4);
});
test("tavily: not called for ordinary chat", async () => {
  const tv = fakeTavily(tavilyOK);
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  await stream(base, { message: "tell me a joke about cats" });
  assert.equal(tv.calls.length, 0);
});
test("tavily: follow-up query uses prior topic; query never exceeds 400 chars", async () => {
  const tv = fakeTavily(tavilyOK);
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  await stream(base, { message: "what about tomorrow's weather?", history: [{ role: "user", content: "weather in Nairobi" }] });
  assert.match(tv.calls[0].q, /^weather in Nairobi/);
  await stream(base, { message: "latest news " + "word ".repeat(200) });
  assert.ok(tv.calls[1].q.length <= 380);
});
test("tavily: failure still answers, tells the model search failed", async () => {
  const tv = fakeTavily(() => { throw new Error("401"); });
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  const r = await stream(base, { message: "latest news please" });
  assert.equal(done(r.events).searchedInternet, false);
  assert.match(mock.groqBodies[0].messages[1].content, /search was attempted but failed/);
  assert.equal(done(r.events).provider, "Groq");
});
test("tavily: hang is cut by the timeout, answer still arrives", async () => {
  const tv = fakeTavily(() => new Promise(() => {}));
  const t0 = Date.now();
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  const r = await stream(base, { message: "latest news please" });
  assert.equal(done(r.events).provider, "Groq");
  assert.ok(Date.now() - t0 < 2000);
});
test("tavily: identical query is served from cache (one API call)", async () => {
  const tv = fakeTavily(tavilyOK);
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  await stream(base, { message: "latest news please" });
  await stream(base, { message: "latest news please" });
  assert.equal(tv.calls.length, 1);
});
test("tavily: empty results are not cached and flagged correctly", async () => {
  const tv = fakeTavily(() => ({ results: [] }));
  const base = await serve(makeAI({ tavilyClient: tv }).streamHandler);
  await stream(base, { message: "latest news please" });
  await stream(base, { message: "latest news please" });
  assert.equal(tv.calls.length, 2);
});
