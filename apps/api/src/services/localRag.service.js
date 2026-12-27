import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KB_DIR = path.resolve(__dirname, "../../../../knowledge-base");

const ANSI_RE = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s*/;
const NOISE_RE =
  /^(added \d+ packages|up to date|found \d+ vulnerabilities|\[?\d+%\]?|npm notice.*|downloading .*)$/i;
const ERROR_LINE_RE =
  /(error|err!|eresolve|failed|exception|traceback|syntaxerror|typeerror|module not found|cannot find module|modulenotfounderror|disallowedhost|oom|exit code 137|killed|command failed|eaddrinuse|could not resolve|enoent|permission denied|command not found|:\s*not found|ebadengine|unsupported engine|missing script|pnpm:\s*not found|yarn:\s*not found)/i;
const ENV_JS_RE = /(?:import\.meta\.env|process\.env)\.([A-Z][A-Z0-9_]{2,})/g;
const ENV_PY_RE = /os\.(?:getenv|environ\.get)\(["']([A-Z][A-Z0-9_]{2,})["']/g;

let cachedDocs = null;

function detectFramework(filename) {
  if (filename.includes("vite-react")) return "vite";
  if (filename.includes("node-express")) return "node";
  if (filename.includes("python-fastapi")) return "python";
  return "platform";
}

function tokenize(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

export function loadKnowledgeBase() {
  if (cachedDocs) return cachedDocs;
  const docs = [];
  if (!fs.existsSync(KB_DIR)) {
    cachedDocs = docs;
    return docs;
  }

  for (const file of fs.readdirSync(KB_DIR).sort()) {
    if (!file.endsWith(".md")) continue;
    const raw = fs.readFileSync(path.join(KB_DIR, file), "utf8");
    const framework = detectFramework(file);
    const parts = raw.split(/^##\s+/m).slice(1);
    for (const part of parts) {
      const lines = part.split(/\r?\n/);
      const title = (lines[0] || "").trim();
      const content = lines.slice(1).join("\n").trim();
      if (!title || !content) continue;
      docs.push({
        source_type: "knowledge_doc",
        source_file: file,
        framework,
        title,
        content,
        tokens: new Set(tokenize(`${framework} ${title} ${content}`))
      });
    }
  }
  cachedDocs = docs;
  return docs;
}

export function pruneLogs(rawLogs, contextLines = 4, maxChars = 3500) {
  const cleaned = String(rawLogs || "")
    .replace(ANSI_RE, "")
    .split(/\r?\n/)
    .map((l) => l.replace(TIMESTAMP_RE, "").trimEnd())
    .filter((l) => l.trim() && !NOISE_RE.test(l.trim()));

  if (cleaned.length === 0) {
    return {
      pruned_text: "No build log output captured.",
      error_signature: "empty-log",
      matched_error_lines: []
    };
  }

  const hits = [];
  cleaned.forEach((line, idx) => {
    if (ERROR_LINE_RE.test(line)) hits.push(idx);
  });

  if (hits.length === 0) {
    const tail = cleaned.slice(-25);
    const sig = crypto
      .createHash("sha1")
      .update(tail[tail.length - 1])
      .digest("hex")
      .slice(0, 16);
    return {
      pruned_text: tail.join("\n").slice(-maxChars),
      error_signature: sig,
      matched_error_lines: tail.slice(-3).reverse()
    };
  }

  const picked = new Set();
  for (const idx of hits) {
    for (let i = Math.max(0, idx - contextLines); i <= Math.min(cleaned.length - 1, idx + contextLines); i++) {
      picked.add(i);
    }
  }
  const ordered = [...picked].sort((a, b) => a - b);
  const excerpt = [];
  let prev = null;
  for (const idx of ordered) {
    if (prev !== null && idx > prev + 1) excerpt.push("...");
    excerpt.push(cleaned[idx]);
    prev = idx;
  }

  const normalized = cleaned[hits[0]]
    .toLowerCase()
    .replace(/(\/[\w.\-/]+|:\d+:\d+|\b[0-9a-f]{7,40}\b)/g, "")
    .trim();
  const sig = crypto.createHash("sha1").update(normalized).digest("hex").slice(0, 16);

  return {
    pruned_text: excerpt.join("\n").slice(-maxChars),
    error_signature: sig,
    matched_error_lines: hits.slice(-5).map((i) => cleaned[i])
  };
}

export function retrieveKnowledge(queryText, framework, limit = 4) {
  const docs = loadKnowledgeBase();
  const qTokens = tokenize(queryText);
  const fw = (framework || "").toLowerCase();

  const scored = docs
    .filter((d) => {
      if (!fw || fw === "unknown" || fw === "static") return true;
      if (fw === "vite" || fw === "cra" || fw === "nextjs") {
        return d.framework === "vite" || d.framework === "node" || d.framework === "platform";
      }
      return d.framework === fw || d.framework === "platform";
    })
    .map((doc) => {
      let score = 0;
      for (const tok of qTokens) {
        if (doc.tokens.has(tok)) score += 1;
        if (doc.title.toLowerCase().includes(tok)) score += 1.5;
      }
      return { doc, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return scored.map(({ doc, score }) => ({
    source_type: doc.source_type,
    framework: doc.framework,
    title: doc.title,
    content: doc.content,
    score
  }));
}

export function localDiagnoseBuild({ framework = "unknown", raw_logs = "", stage = "build" }) {
  const pruned = pruneLogs(raw_logs);
  const matches = retrieveKnowledge(`${framework} ${stage} ${pruned.pruned_text}`, framework, 4);
  const top = matches[0] || null;

  const fixMatch = top?.content.match(/\*\*Fix:\*\*\s*([\s\S]+)/i);
  const codeBlock = top?.content.match(/```[\w]*\n([\s\S]*?)```/);

  const primaryLine =
    [...pruned.matched_error_lines]
      .reverse()
      .find((l) => /(not found|error|err!|eresolve|failed|exception|oom|killed|missing)/i.test(l)) ||
    pruned.matched_error_lines[pruned.matched_error_lines.length - 1] ||
    pruned.matched_error_lines[0];

  return {
    root_cause:
      primaryLine?.slice(0, 180) ||
      `Build failed during ${stage}. Check the retrieved troubleshooting guide.`,
    explanation: top
      ? top.content.split(/\*\*Fix:\*\*/i)[0].trim().slice(0, 360)
      : "No matching knowledge base entry was found. Inspect the pruned log lines for missing dependencies, wrong build commands, or env variables.",
    suggested_fix: codeBlock
      ? codeBlock[1].trim()
      : fixMatch
      ? fixMatch[1].trim().slice(0, 320)
      : "Verify your install/build commands and required environment variables.",
    docs_reference: top ? `${top.framework}: ${top.title}` : "CampusDeploy AI Knowledge Base",
    confidence: top ? Math.min(0.85, 0.45 + top.score * 0.04) : 0.25,
    error_signature: pruned.error_signature,
    mode: "embedded-kb",
    retrieved_sources: matches.map((m) => ({
      title: m.title,
      framework: m.framework,
      source_type: m.source_type
    }))
  };
}

export function localValidateRepo({ repo_full_name, branch = "main", files = {} }) {
  const warnings = [];
  const tech_stack = [];
  const detected = {
    framework: "static",
    type: "static",
    install_cmd: "npm install",
    build_cmd: "npm run build",
    output_dir: "dist",
    tech_stack
  };

  if (files["package.json"]) {
    let pkg = {};
    try {
      pkg = JSON.parse(files["package.json"]);
    } catch {
      warnings.push({
        code: "INVALID_PACKAGE_JSON",
        title: "Invalid package.json syntax",
        message: "package.json could not be parsed as valid JSON.",
        fix: "Validate package.json syntax before deploying."
      });
    }
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const scripts = pkg.scripts || {};
    if (deps.vite) {
      detected.framework = "vite";
      tech_stack.push("Vite");
      if (deps.react) tech_stack.push("React");
      if (deps.tailwindcss) tech_stack.push("Tailwind CSS");
      if (!String(files["vite.config.js"] || "").includes("base")) {
        warnings.push({
          code: "VITE_BASE_PATH",
          title: "Subpath base config not set in vite.config.js",
          message: "CampusDeploy AI injects --base=/sites/{slug}/ automatically, or read VITE_BASE.",
          fix: "base: process.env.VITE_BASE || '/'"
        });
      }
    } else if (deps.next) {
      Object.assign(detected, { framework: "nextjs", type: "backend", output_dir: ".next" });
      tech_stack.push("Next.js");
    } else if (deps["react-scripts"]) {
      Object.assign(detected, { framework: "cra", type: "static", output_dir: "build" });
      tech_stack.push("React (CRA)");
    } else if (deps.express || deps.fastify || deps.koa) {
      Object.assign(detected, { framework: "node", type: "backend", build_cmd: "", output_dir: "." });
      tech_stack.push("Node.js");
      if (deps.express) tech_stack.push("Express");
      if (!scripts.start) {
        warnings.push({
          code: "MISSING_START_SCRIPT",
          title: "Missing start script in package.json",
          message: "Railpack auto-containerization expects a start script.",
          fix: '"start": "node server.js"'
        });
      }
    }
  } else if (files["requirements.txt"]) {
    const req = files["requirements.txt"].toLowerCase();
    Object.assign(detected, {
      framework: req.includes("fastapi") ? "fastapi" : req.includes("django") ? "django" : "python",
      type: "backend",
      install_cmd: "pip install -r requirements.txt",
      build_cmd: "",
      output_dir: "."
    });
    tech_stack.push("Python");
    if (req.includes("fastapi")) {
      tech_stack.push("FastAPI");
      if (!req.includes("uvicorn")) {
        warnings.push({
          code: "MISSING_UVICORN",
          title: "FastAPI listed without uvicorn",
          message: "Add uvicorn to requirements.txt to serve your ASGI app.",
          fix: "echo 'uvicorn[standard]' >> requirements.txt"
        });
      }
    }
  } else {
    warnings.push({
      code: "NO_MANIFEST",
      title: "No package.json or requirements.txt found",
      message: "Assuming plain static HTML/CSS/JS site in root directory.",
      fix: "Leave Build Command empty and set Output Directory to '.'"
    });
  }

  const combined = Object.values(files).join("\n");
  const keys = new Set();
  for (const m of combined.matchAll(ENV_JS_RE)) keys.add(m[1]);
  for (const m of combined.matchAll(ENV_PY_RE)) keys.add(m[1]);
  const ignored = new Set(["NODE_ENV", "PORT", "BASE_URL", "MODE", "DEV", "PROD", "SSR"]);
  const missing_env_keys = [...keys].filter((k) => !ignored.has(k)).slice(0, 12);
  detected.tech_stack = tech_stack.length ? tech_stack : [detected.framework];

  return {
    repo_full_name,
    branch,
    detected,
    warnings,
    missing_env_keys,
    rag_available: true,
    mode: "embedded-kb"
  };
}

export function getLocalRagHealth() {
  const docs = loadKnowledgeBase();
  return {
    ok: docs.length > 0,
    mode: "embedded-kb",
    kb_chunks: docs.length
  };
}
