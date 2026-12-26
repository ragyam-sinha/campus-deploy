import Docker from "dockerode";
import net from "net";

export const docker = new Docker({
  socketPath: process.env.DOCKER_SOCKET_PATH || "/var/run/docker.sock"
});

const MEMORY_LIMIT = Number(process.env.CONTAINER_MEMORY_LIMIT || 512 * 1024 * 1024); // 512 MB
const CPU_LIMIT = Number(process.env.CONTAINER_CPUS || 0.5);
const PIDS_LIMIT = Number(process.env.CONTAINER_PIDS_LIMIT || 64);

function allocateFreePort(start = 10000, end = 11000) {
  return new Promise((resolve, reject) => {
    const tryPort = (port) => {
      if (port > end) return reject(new Error("No free host port available in range"));
      const server = net.createServer();
      server.once("error", () => tryPort(port + 1));
      server.once("listening", () => {
        server.close(() => resolve(port));
      });
      server.listen(port, "127.0.0.1");
    };
    tryPort(start);
  });
}

export async function startContainer({ slug, deploymentId, projectId, imageTag, envVars = {} }) {
  const containerName = `campus-${slug}`;
  const hostPort = await allocateFreePort(
    Number(process.env.PORT_RANGE_START || 10000),
    Number(process.env.PORT_RANGE_END || 11000)
  );
  const internalPort = 8080;

  // Replace any previous container for this slug cleanly
  try {
    const old = docker.getContainer(containerName);
    await old.stop({ t: 5 }).catch(() => {});
    await old.remove({ force: true }).catch(() => {});
  } catch {
    // No existing container
  }

  const envArray = Object.entries({
    ...envVars,
    PORT: String(internalPort),
    HOST: "0.0.0.0"
  }).map(([k, v]) => `${k}=${v}`);

  const container = await docker.createContainer({
    name: containerName,
    Image: imageTag,
    Env: envArray,
    User: "1000:1000", // non-root sandboxing
    Labels: {
      "campus.managed": "true",
      "campus.project_id": projectId,
      "campus.deployment_id": deploymentId,
      "campus.slug": slug
    },
    ExposedPorts: { [`${internalPort}/tcp`]: {} },
    HostConfig: {
      Memory: MEMORY_LIMIT,
      NanoCpus: Math.floor(CPU_LIMIT * 1e9),
      PidsLimit: PIDS_LIMIT,
      Privileged: false,
      SecurityOpt: ["no-new-privileges:true"],
      PortBindings: {
        [`${internalPort}/tcp`]: [{ HostIp: "127.0.0.1", HostPort: String(hostPort) }]
      },
      RestartPolicy: { Name: "no" }
    }
  });

  await container.start();
  return { containerId: container.id, port: hostPort, containerName };
}

export async function stopContainer(containerId) {
  const container = docker.getContainer(containerId);
  await container.stop({ t: 10 }).catch(() => {});
}

export async function wakeContainer(containerId) {
  const container = docker.getContainer(containerId);
  await container.start();
}
