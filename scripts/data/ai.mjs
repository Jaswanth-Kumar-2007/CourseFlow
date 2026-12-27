// AI access for the pipeline. Works with free tiers: Google Gemini, OpenRouter (e.g. NVIDIA Nemotron ":free" models),
// xAI Grok, and Anthropic. Only extracted *text* is ever sent (never a PDF). Callers receive an `ask` function, so tests
// can inject a fake. The model's answer is treated as untrusted JSON: it is parsed leniently here and then checked
// item by item in ai-tasks.mjs.
//
// Configuration (environment variables / GitHub secrets):
//   AI_PROVIDER   nvidia | gemini | openrouter | xai | anthropic, or a comma list tried in order (default: every provider that has a key)
//   AI_MODEL      model id for the first provider (or <PROVIDER>_MODEL, e.g. OPENROUTER_MODEL, to set one per provider)
//   NVIDIA_API_KEY (key from build.nvidia.com, starts with "nvapi-"), GEMINI_API_KEY, OPENROUTER_API_KEY, XAI_API_KEY, ANTHROPIC_API_KEY
//   AI_DELAY_MS   pause between calls to stay inside free-tier rate limits (default 4000)

export const PROVIDERS = {
  nvidia: { kind: "openai", base: "https://integrate.api.nvidia.com/v1", keys: ["NVIDIA_API_KEY", "NGC_API_KEY"], model: "nvidia/nemotron-3.5-super-vl-120b-a12b,nvidia/nemotron-3.5-lightning-30b-a3b" },
  gemini: { kind: "openai", base: "https://generativelanguage.googleapis.com/v1beta/openai", keys: ["GEMINI_API_KEY", "GOOGLE_API_KEY"], model: "gemini-flash-latest,gemini-3.5-flash-lite" },
  openrouter: { kind: "openai", base: "https://openrouter.ai/api/v1", keys: ["OPENROUTER_API_KEY"], model: "nvidia/nemotron-3-ultra-550b-a55b:free", headers: { "X-Title": "CourseFlow data pipeline" } },
  xai: { kind: "openai", base: "https://api.x.ai/v1", keys: ["XAI_API_KEY", "GROK_API_KEY"], model: "grok-4-fast" },
  anthropic: { kind: "anthropic", keys: ["ANTHROPIC_API_KEY"], model: "claude-opus-5-6" },
};
const ORDER = ["nvidia", "gemini", "openrouter", "xai", "anthropic"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const keyOf = (env, p) => PROVIDERS[p].keys.map((k) => env[k]).find(Boolean);

/**
 * A key that starts with "nvapi-" is an NVIDIA key whatever variable it was pasted into (a common mix-up with OpenRouter).
 * Moves it to NVIDIA_API_KEY and points AI_PROVIDER / model settings accordingly. Returns the corrected env plus notes.
 */
export function normalizeEnv(env) {
  const out = { ...env }, notes = [];
  for (const name of Object.keys(PROVIDERS)) {
    if (name === "nvidia") continue;
    for (const k of PROVIDERS[name].keys) {
      if (typeof out[k] === "string" && out[k].trim().startsWith("nvapi-")) {
        if (!out.NVIDIA_API_KEY) out.NVIDIA_API_KEY = out[k].trim();
        out[k] = "";
        if (out.AI_PROVIDER) out.AI_PROVIDER = out.AI_PROVIDER.split(",").map((x) => (x.trim().toLowerCase() === name ? "nvidia" : x)).join(",");
        notes.push(`${k} holds an NVIDIA key (starts with "nvapi-"); it is being used as NVIDIA_API_KEY. Move it there to remove this notice.`);
      }
    }
  }
  return { env: out, notes };
}

/** Providers to try, in order, each with its key and model. Empty when no key is configured. */
export function resolveProviders(rawEnv = process.env) {
  const { env } = normalizeEnv(rawEnv);
  const wanted = (env.AI_PROVIDER ? env.AI_PROVIDER.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) : ORDER);
  const out = [];
  for (const [i, name] of wanted.entries()) {
    if (!PROVIDERS[name]) throw new Error(`Unknown AI_PROVIDER "${name}". Use: ${Object.keys(PROVIDERS).join(", ")}`);
    const apiKey = keyOf(env, name);
    if (!apiKey) continue;
    const models = (env[`${name.toUpperCase()}_MODEL`] || (i === 0 && env.AI_MODEL) || PROVIDERS[name].model).split(",").map((m) => m.trim()).filter(Boolean);
    for (const model of models) out.push({ name, apiKey: apiKey.trim(), model });      // a comma list = models tried in order
  }
  return out;
}

/** Removes anything that looks like a secret from text that will be printed or logged. */
export function redact(text, env = process.env) {
  let t = String(text ?? "");
  for (const v of Object.values(env)) if (typeof v === "string" && v.length >= 12 && /key|token|secret/i.test(Object.keys(env).find((k) => env[k] === v) ?? "")) t = t.split(v).join("[hidden]");
  return t.replace(/nvapi-[A-Za-z0-9_-]+/g, "[hidden]").replace(/\b(sk|AIza|xai|gsk)[-_A-Za-z0-9]{16,}/g, "[hidden]");
}

const HINTS = {
  400: "the request was rejected - the model id may be wrong for this provider",
  401: "the API key was not accepted - check it is copied completely, not expired, and belongs to this provider",
  403: "the key is valid but not allowed to use this model/endpoint - enable API access for the key or use another model",
  404: "the model was not found for this account or is no longer offered to it (NVIDIA answers 'Function not found for account' until a model is enabled for your key; Google closes old models to new users) - set <PROVIDER>_MODEL (e.g. NVIDIA_MODEL, GEMINI_MODEL) to one your key can use; the test lists some when it can",
  410: "this model has been retired - choose another model id",
  502: "the provider's servers failed for a moment (temporary on their side, not your key) - the test retries; if it keeps failing try again in a few minutes or use another model",
  503: "the provider is overloaded right now (temporary) - try again in a few minutes",
  504: "the provider timed out (temporary) - try again in a few minutes",
  429: "rate limit or free quota reached - wait and retry, or add another provider key",
};

/** Model ids the key can see (OpenAI-style /models), filtered to Nemotron-like names first. Best effort: [] on any problem. */
export async function listModels(p, { fetchImpl = globalThis.fetch, limit = 12 } = {}) {
  try {
    const cfg = PROVIDERS[p.name];
    if (!cfg?.base) return [];
    const res = await fetchImpl(`${cfg.base}/models`, { headers: { Authorization: `Bearer ${p.apiKey}`, ...(cfg.headers ?? {}) }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return [];
    const ids = ((await res.json()).data ?? []).map((m) => m.id).filter(Boolean);
    const pref = ids.filter((id) => /nemotron/i.test(id));
    return (pref.length ? pref : ids).slice(0, limit);
  } catch { return []; }
}

/** One tiny request to one provider (no retries). Never throws. -> { ok, provider, model, ms, error?, hint? } */
export async function testProvider(p, { fetchImpl = globalThis.fetch, env = process.env, attempts = 3, wait = sleep, delayMs = 2500 } = {}) {
  let last;
  for (let i = 1; i <= attempts; i++) {
    last = await testProviderOnce(p, { fetchImpl, env });
    if (last.ok || !last.transient || i === attempts) break;
    await wait(delayMs * i);
  }
  if (!last.ok && last.attempts !== undefined) last.error += ` (after ${attempts} tries)`;
  delete last.transient; delete last.attempts;
  return last;
}

async function testProviderOnce(p, { fetchImpl, env }) {
  const started = Date.now();
  const schema = { type: "object", required: ["ok"], properties: { ok: { type: "boolean" } } };
  try {
    const system = "You answer with JSON only.";
    const prompt = 'Reply with exactly this JSON object and nothing else: {"ok": true}';
    const text = p.name === "anthropic" ? await callAnthropic({ p, system, prompt, schema }) : await callOpenAiStyle({ p, system, prompt, schema, fetchImpl, signal: AbortSignal.timeout(60000) });
    let json;
    try { json = extractJson(text); } catch { return { ok: false, provider: p.name, model: p.model, ms: Date.now() - started, error: `connected, but the reply was not JSON: "${redact(String(text).slice(0, 120), env)}"`, hint: "the pipeline needs JSON answers - choose a model that follows instructions" }; }
    checkShape(json, schema);
    return { ok: true, provider: p.name, model: p.model, ms: Date.now() - started };
  } catch (e) {
    let hint = HINTS[e.status] ?? (e.name === "TimeoutError" ? "no answer within 60 s - provider busy or unreachable" : undefined);
    if (e.status === 404 || e.status === 410) {
      const models = await listModels(p, { fetchImpl });
      if (models.length) hint += `. Models visible to your key: ${models.join(", ")}`;
    }
    const transient = !e.status || e.status === 429 || e.status >= 500;
    return { ok: false, provider: p.name, model: p.model, ms: Date.now() - started, error: redact(e.message, env), hint, transient, attempts: transient ? 1 : undefined };
  }
}

/** Pulls the first JSON object out of a model reply, tolerating ```json fences and chatter around it. */
export function extractJson(text) {
  const t = String(text ?? "").replace(/^\uFEFF/, "").trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const body = fenced ? fenced[1] : t;
  const a = body.indexOf("{"), b = body.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("reply contained no JSON object");
  return JSON.parse(body.slice(a, b + 1));
}

/** Minimal structural check against the schema we send: required keys exist and arrays are arrays. */
export function checkShape(value, schema) {
  if (!value || typeof value !== "object") throw new Error("reply is not a JSON object");
  for (const k of schema.required ?? []) {
    if (!(k in value)) throw new Error(`reply is missing "${k}"`);
    if (schema.properties?.[k]?.type === "array" && !Array.isArray(value[k])) throw new Error(`"${k}" is not a list`);
  }
}

async function callOpenAiStyle({ p, system, prompt, schema, fetchImpl, signal }) {
  const body = (jsonMode) => JSON.stringify({
    model: p.model, temperature: 0,
    messages: [{ role: "system", content: system }, { role: "user", content: `${prompt}\n\nReply with ONLY one JSON object (no commentary, no code fences) that matches this JSON Schema:\n${JSON.stringify(schema)}` }],
    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
  });
  const cfg = PROVIDERS[p.name];
  const send = (jsonMode) => fetchImpl(`${cfg.base}/chat/completions`, { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.apiKey}`, ...(cfg.headers ?? {}) }, body: body(jsonMode) });
  let res = await send(true);
  if (res.status === 400) res = await send(false);              // some free models reject response_format
  if (!res.ok) { const e = new Error(`${p.name} HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`); e.status = res.status; throw e; }
  const data = await res.json();
  const choice = data.choices?.[0];
  if (choice?.finish_reason === "length") throw new Error("reply was cut off (too long)");
  return choice?.message?.content ?? "";
}

async function callAnthropic({ p, system, prompt, schema }) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: p.apiKey });
  const msg = await client.messages.stream({ model: p.model, max_tokens: 16000, system, output_config: { effort: "medium", format: { type: "json_schema", schema } }, messages: [{ role: "user", content: prompt }] }).finalMessage();
  if (msg.stop_reason !== "end_turn") throw new Error(`model stopped with "${msg.stop_reason}"`);
  return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
}

/** Returns `ask({system, prompt, schema})` -> parsed JSON, or null when no provider has a key. */
export function makeAsk({ env = process.env, fetchImpl = globalThis.fetch, delayMs = Number(env.AI_DELAY_MS || 4000), retries = 3, wait = sleep } = {}) {
  const providers = resolveProviders(env);
  if (!providers.length) return null;
  let first = true;
  const ask = async function ask({ system, prompt, schema }) {
    const failures = [];
    for (const p of providers) {
      for (let attempt = 1; attempt <= retries; attempt++) {
        if (!first) await wait(delayMs); first = false;
        try {
          const text = p.name === "anthropic" ? await callAnthropic({ p, system, prompt, schema }) : await callOpenAiStyle({ p, system, prompt, schema, fetchImpl, signal: AbortSignal.timeout(120000) });
          const json = extractJson(text);
          checkShape(json, schema);
          return json;
        } catch (e) {
          failures.push(`${p.name}/${p.model} try ${attempt}: ${e.message}`);
          const transient = !e.status || e.status === 429 || e.status >= 500;
          if (e.status === 401 || e.status === 403 || e.status === 404) break;                      // bad key / unknown model: next provider
          if (!transient && e.status) break;
          await wait(delayMs * attempt * 2);
        }
      }
    }
    throw new Error(`all AI providers failed - ${failures.slice(-4).join(" | ")}`);
  };
  ask.label = providers.map((p) => `${p.name}:${p.model}`).join(" → ");
  return ask;
}
export const modelName = (ask) => ask?.label ?? "none";
