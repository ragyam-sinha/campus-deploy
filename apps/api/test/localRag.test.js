import test from "node:test";
import assert from "node:assert/strict";
import {
  getLocalRagHealth,
  loadKnowledgeBase,
  localDiagnoseBuild,
  localValidateRepo,
  pruneLogs
} from "../src/services/localRag.service.js";

test("embedded RAG loads curated knowledge-base markdown chunks", () => {
  const docs = loadKnowledgeBase();
  assert.ok(docs.length >= 10, `expected >= 10 KB chunks, got ${docs.length}`);
  const health = getLocalRagHealth();
  assert.equal(health.ok, true);
  assert.equal(health.mode, "embedded-kb");
});

test("pruneLogs strips ANSI codes and extracts error context", () => {
  const raw =
    "\x1b[32madded 120 packages\x1b[0m\n" +
    "vite v6 building for production...\n" +
    "ERROR: Could not resolve \"./Button\" from \"src/App.jsx\"\n" +
    "Build failed in 1.2s\n";
  const result = pruneLogs(raw);
  assert.ok(!result.pruned_text.includes("\x1b"));
  assert.ok(result.pruned_text.includes("Could not resolve"));
  assert.ok(result.error_signature.length === 16);
});

test("localDiagnoseBuild retrieves matching Vite fix guide", () => {
  const diag = localDiagnoseBuild({
    framework: "vite",
    raw_logs: "ERR! ERESOLVE unable to resolve dependency tree\nnpm ERR! peer react@18"
  });
  assert.equal(diag.mode, "embedded-kb");
  assert.ok(diag.docs_reference.toLowerCase().includes("vite"));
  assert.ok(diag.retrieved_sources.length > 0);
});

test("localValidateRepo detects Vite + missing base + env vars", () => {
  const res = localValidateRepo({
    repo_full_name: "student/demo",
    branch: "main",
    files: {
      "package.json": JSON.stringify({ dependencies: { react: "18.3.1", vite: "6.0.0" } }),
      "vite.config.js": "export default { plugins: [] }; // import.meta.env.VITE_API_URL"
    }
  });
  assert.equal(res.detected.framework, "vite");
  assert.ok(res.warnings.some((w) => w.code === "VITE_BASE_PATH"));
  assert.ok(res.missing_env_keys.includes("VITE_API_URL"));
});
