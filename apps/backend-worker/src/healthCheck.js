export async function waitForHealthy(port, { timeoutMs = 45000, intervalMs = 1500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  const urls = [`http://127.0.0.1:${port}/health`, `http://127.0.0.1:${port}/`];

  while (Date.now() < deadline) {
    for (const url of urls) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
        if (res.status < 500) {
          return { healthy: true, url, status: res.status };
        }
      } catch {
        // Container still booting
      }
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  return { healthy: false };
}
