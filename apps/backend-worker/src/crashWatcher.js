import { docker } from "./runner.js";

export async function startCrashWatcher({ onCrash }) {
  const stream = await docker.getEvents({
    filters: {
      type: ["container"],
      event: ["die", "oom"],
      label: ["campus.managed=true"]
    }
  });

  stream.on("data", async (chunk) => {
    try {
      const event = JSON.parse(chunk.toString("utf8"));
      const attrs = event.Actor?.Attributes || {};
      const exitCode = Number(attrs.exitCode ?? -1);
      // Normal stop (0 or 143 SIGTERM from auto-sleep) is not a crash
      if (event.Action === "die" && (exitCode === 0 || exitCode === 143)) return;

      const containerId = event.Actor?.ID;
      let logs = "";
      try {
        const container = docker.getContainer(containerId);
        const raw = await container.logs({ stdout: true, stderr: true, tail: 120 });
        logs = raw.toString("utf8");
      } catch {
        logs = `Container exited with event=${event.Action}, exitCode=${exitCode}`;
      }

      await onCrash({
        containerId,
        projectId: attrs["campus.project_id"],
        deploymentId: attrs["campus.deployment_id"],
        slug: attrs["campus.slug"],
        exitCode,
        action: event.Action,
        logs
      });
    } catch (err) {
      console.error("[crashWatcher] error processing event:", err.message);
    }
  });

  console.log("[crashWatcher] listening for Docker die/oom events");
  return stream;
}
