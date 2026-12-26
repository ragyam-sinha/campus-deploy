import { EventEmitter } from "events";

const emitter = new EventEmitter();
emitter.setMaxListeners(200);

export function publishLog(deploymentId, event) {
  emitter.emit(`deploy:${deploymentId}`, {
    timestamp: new Date().toISOString(),
    ...event
  });
}

export function subscribeLog(deploymentId, handler) {
  const channel = `deploy:${deploymentId}`;
  emitter.on(channel, handler);
  return () => emitter.off(channel, handler);
}
