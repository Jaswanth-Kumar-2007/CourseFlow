// npm run ai:test  (or the "Test AI connection" workflow): sends one tiny request to every configured provider
// and prints SUCCESS or FAILED with the reason. Keys are never printed. Exit code 1 if any provider failed or none is configured.
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { normalizeEnv, resolveProviders, testProvider } from "./ai.mjs";

export async function runAiTest({ env = process.env, fetchImpl, log = console.log, only = env.AI_TEST_PROVIDER, opts } = {}) {
  const { notes } = normalizeEnv(env);
  const lines = [];
  const say = (l) => { lines.push(l); log(l); };
  for (const n of notes) say(`ℹ️  ${n}`);
  let providers;
  try { providers = resolveProviders(env); } catch (e) { say(`❌ FAILED  ${e.message}`); return { ok: false, lines }; }
  const wanted = String(only ?? "").trim().toLowerCase();
  const filtered = wanted !== "" && wanted !== "all";       // "" / "all" = every provider that has a key
  if (filtered) providers = providers.filter((p) => p.name === wanted);
  if (!providers.length) {
    say(`❌ FAILED  no API key found${filtered ? ` for "${wanted}"` : ""}. Set NVIDIA_API_KEY, OPENROUTER_API_KEY, GEMINI_API_KEY, XAI_API_KEY or ANTHROPIC_API_KEY (.env locally, repository secrets on GitHub).`);
    return { ok: false, lines };
  }
  const worked = new Set(), tried = new Set();
  for (const p of providers) {
    tried.add(p.name);
    const r = await testProvider(p, { fetchImpl, env, ...(opts ?? {}) });
    if (r.ok) { worked.add(p.name); say(`✅ SUCCESS  ${r.provider} · ${r.model} · answered in ${r.ms} ms`); }
    else { say(`❌ FAILED   ${r.provider} · ${r.model} · ${r.error}`); if (r.hint) say(`           → ${r.hint}`); }
  }
  // a provider counts as working when at least one of its models answered (the pipeline falls back to the next model)
  const allOk = [...tried].every((n) => worked.has(n));
  say(allOk ? "\nResult: SUCCESS - the AI connection works." : "\nResult: FAILED - see the messages above.");
  return { ok: allOk, lines };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await runAiTest();
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## AI connection test\n\n\`\`\`\n${r.lines.join("\n")}\n\`\`\`\n`);
  process.exit(r.ok ? 0 : 1);
}
