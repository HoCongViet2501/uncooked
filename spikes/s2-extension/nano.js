import { FIXTURES, VERDICT_SCHEMA, buildClassifyPrompt, parseVerdict, scoreRuns } from "./nano-core.js";

const status = document.getElementById("status");
const out = document.getElementById("result");
const report = (obj) => {
  out.textContent = JSON.stringify(obj, null, 2);
  out.dataset.done = "true";
};

/** @type {any} */
const LM = /** @type {any} */ (globalThis).LanguageModel;

async function main() {
  const chrome = navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] ?? "unknown";
  if (!LM) return report({ chrome, availability: "no LanguageModel global" });

  const availability = await LM.availability();
  if (availability === "unavailable") return report({ chrome, availability });

  status.textContent = `availability: ${availability}; creating session (may download the model)…`;
  const createStarted = performance.now();
  const session = await LM.create({
    monitor(m) {
      m.addEventListener("downloadprogress", (e) => {
        status.textContent = `downloading model: ${Math.round(e.loaded * 100)}%`;
      });
    },
  });
  const createMs = Math.round(performance.now() - createStarted);

  const runs = [];
  for (const [i, f] of FIXTURES.entries()) {
    status.textContent = `classifying ${i + 1}/${FIXTURES.length}`;
    const s = await session.clone();
    const started = performance.now();
    const text = await s.prompt(buildClassifyPrompt(f.task, f.tab), { responseConstraint: VERDICT_SCHEMA });
    const ms = Math.round(performance.now() - started);
    s.destroy();
    runs.push({ domain: f.tab.domain, title: f.tab.title, expected: f.expected, got: parseVerdict(text), ms });
  }
  status.textContent = "done";
  report({ chrome, availability, createMs, score: scoreRuns(runs), runs });
}

main().catch((err) => report({ error: String(err) }));
