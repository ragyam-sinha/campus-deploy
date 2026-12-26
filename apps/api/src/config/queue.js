import PgBoss from "pg-boss";
import { env } from "./env.js";

let bossInstance = null;

export const QUEUE_NAMES = {
  BACKEND_BUILD: "backend-build-job",
  STATIC_BUILD: "static-build-job"
};

export async function startQueue() {
  if (!env.databaseUrl || env.queueDriver !== "pg-boss") {
    return null;
  }
  if (bossInstance) return bossInstance;

  bossInstance = new PgBoss({
    connectionString: env.databaseUrl,
    schema: "pgboss",
    ssl: env.databaseUrl.includes("localhost") || env.databaseUrl.includes("127.0.0.1")
      ? false
      : { rejectUnauthorized: false }
  });

  bossInstance.on("error", (err) => {
    console.error("[pg-boss] error:", err.message);
  });

  await bossInstance.start();
  await bossInstance.createQueue(QUEUE_NAMES.BACKEND_BUILD);
  await bossInstance.createQueue(QUEUE_NAMES.STATIC_BUILD);
  console.log("[pg-boss] queue started");
  return bossInstance;
}

export async function enqueueJob(queueName, payload, options = {}) {
  if (!bossInstance) {
    console.warn(`[queue] pg-boss not initialized; skipping enqueue for ${queueName}`);
    return null;
  }
  return bossInstance.send(queueName, payload, {
    retryLimit: 2,
    retryDelay: 10,
    expireInSeconds: 600,
    ...options
  });
}

export async function stopQueue() {
  if (bossInstance) {
    await bossInstance.stop();
    bossInstance = null;
  }
}
