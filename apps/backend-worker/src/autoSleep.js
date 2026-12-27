import { stopContainer, wakeContainer } from "./runner.js";
import { waitForHealthy } from "./healthCheck.js";

const IDLE_TIMEOUT_MS = Number(process.env.AUTO_SLEEP_MINUTES || 15) * 60 * 1000;
const ALWAYS_ON_SLUGS = new Set(
  String(process.env.ALWAYS_ON_SLUGS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);
const registry = new Map(); // slug -> { containerId, port, lastAccessMs, sleeping, alwaysOn }

export function isAlwaysOnSlug(slug) {
  return ALWAYS_ON_SLUGS.has(String(slug || "").toLowerCase());
}

export function registerContainer({ slug, containerId, port, upstream, alwaysOn = false }) {
  registry.set(slug, {
    containerId,
    port,
    upstream: upstream || `127.0.0.1:${port}`,
    lastAccessMs: Date.now(),
    sleeping: false,
    alwaysOn: alwaysOn || isAlwaysOnSlug(slug)
  });
}

export function touchContainer(slug) {
  const entry = registry.get(slug);
  if (entry) entry.lastAccessMs = Date.now();
}

export async function ensureAwake(slug) {
  const entry = registry.get(slug);
  if (!entry) return null;
  entry.lastAccessMs = Date.now();
  if (!entry.sleeping) return entry;

  await wakeContainer(entry.containerId);
  await waitForHealthy(entry.upstream || entry.port, { timeoutMs: 30000 });
  entry.sleeping = false;
  return entry;
}

export function startAutoSleepMonitor(checkIntervalMs = 60000) {
  const timer = setInterval(async () => {
    const now = Date.now();
    for (const [slug, entry] of registry.entries()) {
      if (entry.alwaysOn) continue;
      if (!entry.sleeping && now - entry.lastAccessMs > IDLE_TIMEOUT_MS) {
        console.log(`[autoSleep] Suspending idle container: ${slug}`);
        await stopContainer(entry.containerId);
        entry.sleeping = true;
      }
    }
  }, checkIntervalMs);

  return () => clearInterval(timer);
}
