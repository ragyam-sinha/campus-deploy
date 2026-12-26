import { stopContainer, wakeContainer } from "./runner.js";
import { waitForHealthy } from "./healthCheck.js";

const IDLE_TIMEOUT_MS = Number(process.env.AUTO_SLEEP_MINUTES || 15) * 60 * 1000;
const registry = new Map(); // slug -> { containerId, port, lastAccessMs, sleeping }

export function registerContainer({ slug, containerId, port }) {
  registry.set(slug, {
    containerId,
    port,
    lastAccessMs: Date.now(),
    sleeping: false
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
  await waitForHealthy(entry.port, { timeoutMs: 30000 });
  entry.sleeping = false;
  return entry;
}

export function startAutoSleepMonitor(checkIntervalMs = 60000) {
  const timer = setInterval(async () => {
    const now = Date.now();
    for (const [slug, entry] of registry.entries()) {
      if (!entry.sleeping && now - entry.lastAccessMs > IDLE_TIMEOUT_MS) {
        console.log(`[autoSleep] Suspending idle container: ${slug}`);
        await stopContainer(entry.containerId);
        entry.sleeping = true;
      }
    }
  }, checkIntervalMs);

  return () => clearInterval(timer);
}
