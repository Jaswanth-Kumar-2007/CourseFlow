import test from "node:test";
import assert from "node:assert/strict";
import { extractJson, checkShape, makeAsk, resolveProviders } from "../ai.mjs";

const schema = { type: "object", required: ["rows"], properties: { rows: { type: "array" } } };
const reply = (content, status = 200) => ({ ok: status < 400, status, text: async () => String(content), json: async () => ({ choices: [{ message: { content }, finish_reason: "stop" }] }) });
const noWait = async () => {};

test("providers are picked from the keys that exist, in order, with model overrides", () => {
  assert.deepEqual(resolveProviders({}), []);
  const all = resolveProviders({ GEMINI_API_KEY: "g", OPENROUTER_API_KEY: "o", XAI_API_KEY: "x" });
  assert.deepEqual([...new Set(all.map((p) => p.name))], ["gemini", "openrouter", "xai"]);
  const one = resolveProviders({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "o", AI_MODEL: "nvidia/some-nemotron:free" });
  assert.equal(one[0].model, "nvidia/some-nemotron:free");
  assert.deepEqual(resolveProviders({ AI_PROVIDER: "xai", GEMINI_API_KEY: "g" }), []);     // chosen provider has no key
  assert.throws(() => resolveProviders({ AI_PROVIDER: "bogus" }), /Unknown AI_PROVIDER/);
});

test("lenient JSON extraction", () => {
  assert.deepEqual(extractJson('Sure!\n```json\n{"rows": []}\n```'), { rows: [] });
  assert.deepEqual(extractJson('{"rows":[1]} trailing'), { rows: [1] });
  assert.throws(() => extractJson("no json here"));
  assert.throws(() => checkShape({}, schema), /missing/);
  assert.throws(() => checkShape({ rows: "x" }, schema), /not a list/);
});

test("ask: no keys -> null; success; retry on 429; fall back to the next provider", async () => {
  assert.equal(makeAsk({ env: {} }), null);
  const env = { GEMINI_API_KEY: "g", OPENROUTER_API_KEY: "o" };
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    if (url.includes("generativelanguage")) return reply("rate limited", 429);
    return reply('```json\n{"rows": [{"a": 1}]}\n```');
  };
  const ask = makeAsk({ env, fetchImpl, delayMs: 0, wait: noWait });
  assert.deepEqual(await ask({ system: "s", prompt: "p", schema }), { rows: [{ a: 1 }] });
  assert.ok(calls.filter((u) => u.includes("generativelanguage")).length >= 2);               // retried
  assert.ok(calls.some((u) => u.includes("openrouter.ai")));                                  // then fell back
  assert.match(ask.label, /gemini:.* → openrouter:/);
});

test("ask: a reply that is not valid for the schema is an error, not data", async () => {
  const ask = makeAsk({ env: { XAI_API_KEY: "x" }, fetchImpl: async () => reply('{"wrong": 1}'), delayMs: 0, retries: 1, wait: noWait });
  await assert.rejects(() => ask({ system: "s", prompt: "p", schema }), /all AI providers failed/);
});

import { normalizeEnv, testProvider, redact } from "../ai.mjs";
import { runAiTest } from "../ai-test.mjs";

const FAKE = "nvapi-" + "A".repeat(40);

test("an NVIDIA key pasted into the wrong variable is still found and used as NVIDIA", () => {
  const { env, notes } = normalizeEnv({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: FAKE, OPENROUTER_MODEL: "x:free" });
  assert.equal(env.NVIDIA_API_KEY, FAKE); assert.equal(env.OPENROUTER_API_KEY, ""); assert.equal(env.AI_PROVIDER, "nvidia");
  assert.match(notes[0], /OPENROUTER_API_KEY holds an NVIDIA key/);
  const p = resolveProviders({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: FAKE, OPENROUTER_MODEL: "x:free" });
  assert.equal(p.length, 2); assert.ok(p.every((x) => x.name === "nvidia")); assert.equal(p[0].model, "nvidia/nemotron-3.5-super-vl-120b-a12b");
  const direct = resolveProviders({ AI_PROVIDER: "nvidia", NVIDIA_API_KEY: FAKE, NVIDIA_MODEL: "nvidia/llama-3.1-nemotron-ultra-253b-v1" });
  assert.equal(direct[0].model, "nvidia/llama-3.1-nemotron-ultra-253b-v1");
});

test("NVIDIA requests go to integrate.api.nvidia.com with a bearer key", async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url, auth: init.headers.Authorization, body: JSON.parse(init.body) }; return reply('{"ok": true}'); };
  const r = await testProvider({ name: "nvidia", apiKey: FAKE, model: "nvidia/nemotron-3-ultra-550b-a55b" }, { fetchImpl, env: {} });
  assert.equal(r.ok, true);
  assert.equal(seen.url, "https://integrate.api.nvidia.com/v1/chat/completions");
  assert.equal(seen.auth, `Bearer ${FAKE}`); assert.equal(seen.body.model, "nvidia/nemotron-3-ultra-550b-a55b");
});

test("connection test reports SUCCESS / FAILED with a reason and never prints the key", async () => {
  const out = [];
  const ok = await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl: async () => reply('{"ok": true}'), log: (l) => out.push(l) });
  assert.equal(ok.ok, true); assert.match(out.join("\n"), /✅ SUCCESS .*nvidia/); assert.match(out.join("\n"), /Result: SUCCESS/);

  const bad = [];
  const r404 = await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl: async () => reply(`Function not found for account (key ${FAKE})`, 404), log: (l) => bad.push(l) });
  const text = bad.join("\n");
  assert.equal(r404.ok, false); assert.match(text, /❌ FAILED .*nvidia/); assert.match(text, /HTTP 404/); assert.match(text, /not found for this account/);
  assert.ok(!text.includes(FAKE), "the key must never appear in output");

  const r401 = []; await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl: async () => reply("bad key", 401), log: (l) => r401.push(l) });
  assert.match(r401.join("\n"), /key was not accepted/);

  const none = []; const rn = await runAiTest({ env: {}, log: (l) => none.push(l) });
  assert.equal(rn.ok, false); assert.match(none.join("\n"), /no API key found/);

  const notJson = []; const rj = await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl: async () => reply("Sure! I am fine."), log: (l) => notJson.push(l) });
  assert.equal(rj.ok, false); assert.match(notJson.join("\n"), /not JSON/);
  assert.ok(!redact(`x ${FAKE} y`, {}).includes(FAKE));
});

test("transient provider errors (502) are retried; a model list falls back to the next model", async () => {
  let n = 0;
  const flaky = async () => (++n < 3 ? reply('{"title":"Bad Gateway"}', 502) : reply('{"ok": true}'));
  const r = await testProvider({ name: "nvidia", apiKey: FAKE, model: "m" }, { fetchImpl: flaky, env: {}, wait: async () => {} });
  assert.equal(r.ok, true); assert.equal(n, 3);

  const down = []; const rr = await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl: async () => reply("Bad Gateway", 502), log: (l) => down.push(l), opts: { wait: async () => {} } });
  const text = down.join("\n");
  assert.equal(rr.ok, false); assert.match(text, /HTTP 502/); assert.match(text, /temporary/); assert.match(text, /after 3 tries/);

  const ps = resolveProviders({ NVIDIA_API_KEY: FAKE });
  assert.deepEqual(ps.map((p) => p.model), ["nvidia/nemotron-3.5-super-vl-120b-a12b", "nvidia/nemotron-3.5-lightning-30b-a3b"]);
  assert.deepEqual(resolveProviders({ NVIDIA_API_KEY: FAKE, NVIDIA_MODEL: "a/b, c/d" }).map((p) => p.model), ["a/b", "c/d"]);

  // first model returns 502, the second answers: the pipeline's ask() succeeds through the fallback
  const seen = [];
  const ask = makeAsk({ env: { NVIDIA_API_KEY: FAKE }, delayMs: 0, retries: 1, wait: async () => {}, fetchImpl: async (u, init) => { const m = JSON.parse(init.body).model; seen.push(m); return m.includes("super-vl") ? reply("x", 502) : reply('{"rows": []}'); } });
  assert.deepEqual(await ask({ system: "s", prompt: "p", schema }), { rows: [] });
  assert.ok(seen.some((m) => m.includes("lightning")));
});

test('the workflow input "all" (or empty) tests every provider that has a key', async () => {
  const fetchImpl = async () => reply('{"ok": true}');
  for (const only of ["all", "ALL", "", undefined]) {
    const out = [];
    const r = await runAiTest({ env: { NVIDIA_API_KEY: FAKE, GEMINI_API_KEY: "g".repeat(30) }, fetchImpl, log: (l) => out.push(l), only });
    assert.equal(r.ok, true, String(only));
    assert.match(out.join("\n"), /SUCCESS .*nvidia/); assert.match(out.join("\n"), /SUCCESS .*gemini/);
  }
  const one = []; await runAiTest({ env: { NVIDIA_API_KEY: FAKE, GEMINI_API_KEY: "g".repeat(30) }, fetchImpl, log: (l) => one.push(l), only: "gemini" });
  assert.ok(!one.join("\n").includes("nvidia ·"));
  const none = []; await runAiTest({ env: { NVIDIA_API_KEY: FAKE }, fetchImpl, log: (l) => none.push(l), only: "xai" });
  assert.match(none.join("\n"), /no API key found for "xai"/);
});
