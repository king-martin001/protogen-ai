"use strict";
// Extracts the REAL functions from script.js and runs them with a fake Response.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const src = fs.readFileSync(__dirname + "/script.js", "utf8").replace(/\r\n/g, "\n");
function grab(startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = src.indexOf(endMarker, a);
  assert.ok(a >= 0 && b > a, "marker not found: " + startMarker);
  return src.slice(a, b);
}
const code =
  grab("function createAnswerGroupQueue()", "/* ====") +
  grab("function createSentenceGrouper(queue)", "/* ====") +
  grab("async function readStreamingResponse(", "/* LIVE STREAMING SPEECH");
const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} }, DOMException, TextDecoder });
vm.runInContext(code + "\nthis.api={createAnswerGroupQueue,createSentenceGrouper,readStreamingResponse};", ctx);
const { createAnswerGroupQueue, createSentenceGrouper, readStreamingResponse } = ctx.api;

function fakeResponse(chunks, ok = true) {
  const enc = new TextEncoder();
  return { ok, status: ok ? 200 : 500, body: new ReadableStream({
    start(c) { chunks.forEach(x => c.enqueue(enc.encode(x))); c.close(); } }) };
}
const line = (o) => JSON.stringify(o) + "\n";
async function drain(queue) { const out = []; for await (const g of queue) out.push(g); return out; }

test("reader: normal stream returns the final answer", async () => {
  const q = createAnswerGroupQueue();
  const r = await readStreamingResponse(fakeResponse([
    line({ type: "meta", provider: "Groq" }), line({ type: "token", text: "Hi there. " }),
    line({ type: "token", text: "Bye." }), line({ type: "done", answer: "Hi there. Bye.", provider: "Groq", model: "m", sources: [] })
  ]), null, q);
  assert.equal(r.answer, "Hi there. Bye.");
  assert.equal(r.provider, "Groq");
});
test("reader: a malformed line no longer kills the answer", async () => {
  const q = createAnswerGroupQueue();
  const r = await readStreamingResponse(fakeResponse([
    "{garbage\n", line({ type: "token", text: "Still fine." }), line({ type: "done", answer: "Still fine.", provider: "Groq" })
  ]), null, q);
  assert.equal(r.answer, "Still fine.");
});
test("reader: a line split across network chunks is reassembled", async () => {
  const q = createAnswerGroupQueue();
  const l = line({ type: "token", text: "Whole." });
  const r = await readStreamingResponse(fakeResponse([l.slice(0, 9), l.slice(9), line({ type: "done", answer: "Whole." })]), null, q);
  assert.equal(r.answer, "Whole.");
});
test("reader: server error event shows the server's message", async () => {
  const q = createAnswerGroupQueue();
  q.next().catch(() => {});
  await assert.rejects(
    readStreamingResponse(fakeResponse([line({ type: "error", error: "The Groq response was interrupted. Please try again." })]), null, q),
    /interrupted/);
});
test("reader: connection drop after text keeps the received answer", async () => {
  const q = createAnswerGroupQueue();
  const r = await readStreamingResponse(fakeResponse([line({ type: "token", text: "Partial answer." })]), null, q);
  assert.equal(r.answer, "Partial answer.");
});
test("reader: truly empty stream is still an error", async () => {
  const q = createAnswerGroupQueue();
  q.next().catch(() => {});
  await assert.rejects(readStreamingResponse(fakeResponse([line({ type: "meta" })]), null, q), /empty answer/);
});
test("reader: ignores the new 'status' event type safely", async () => {
  const q = createAnswerGroupQueue();
  const r = await readStreamingResponse(fakeResponse([line({ type: "status", status: "searching" }), line({ type: "token", text: "Ok." }), line({ type: "done", answer: "Ok." })]), null, q);
  assert.equal(r.answer, "Ok.");
});
test("grouper: first group is a single sentence, later groups are two", async () => {
  const q = createAnswerGroupQueue();
  const g = createSentenceGrouper(q);
  g.addToken("This is the first sentence. Second one here. Third one here. Fourth one here. Fifth.");
  g.finish(); q.close();
  assert.deepEqual(await drain(q), [
    "This is the first sentence.",
    "Second one here. Third one here.",
    "Fourth one here. Fifth."
  ]);
});
test("grouper: a very short first sentence is merged so speech doesn't stutter", async () => {
  const q = createAnswerGroupQueue();
  const g = createSentenceGrouper(q);
  g.addToken("Sure. Here is the longer explanation you asked for. Another sentence."); g.finish(); q.close();
  const groups = await drain(q);
  assert.equal(groups[0], "Sure. Here is the longer explanation you asked for.");
});
test("grouper: decimals are not split", async () => {
  const q = createAnswerGroupQueue();
  const g = createSentenceGrouper(q);
  g.addToken("The answer is 3.14 exactly, which is neat to know."); g.finish(); q.close();
  assert.deepEqual(await drain(q), ["The answer is 3.14 exactly, which is neat to know."]);
});
