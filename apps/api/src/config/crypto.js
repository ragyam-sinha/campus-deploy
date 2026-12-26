import crypto from "crypto";
import { env } from "./env.js";

const ALGORITHM = "aes-256-gcm";

function resolveKey(customKeyHex) {
  const source = customKeyHex ?? env.encryptionKey;
  if (/^[0-9a-fA-F]{64}$/.test(source)) {
    return Buffer.from(source, "hex");
  }
  if (!env.isProd) {
    // Deterministic dev fallback so local tests/boot work without setup
    return crypto.createHash("sha256").update(source || "campus-deploy-dev-key").digest();
  }
  throw new Error("ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes) in production.");
}

export function encryptSecret(plainText, keyHex) {
  const key = resolveKey(keyHex);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedVal: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64")
  };
}

export function decryptSecret({ encryptedVal, iv, authTag }, keyHex) {
  const key = resolveKey(keyHex);
  const decipher = crypto.createDecipheriv(ALGORITHM, key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedVal, "base64")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

export function packToken(token, keyHex) {
  if (!token) return null;
  const { encryptedVal, iv, authTag } = encryptSecret(token, keyHex);
  return `${iv}:${authTag}:${encryptedVal}`;
}

export function unpackToken(packed, keyHex) {
  if (!packed) return null;
  const [iv, authTag, encryptedVal] = packed.split(":");
  if (!iv || !authTag || !encryptedVal) return null;
  return decryptSecret({ iv, authTag, encryptedVal }, keyHex);
}

export function maskSecrets(logText, secretValues = []) {
  if (!logText) return "";
  let masked = String(logText);
  for (const val of secretValues) {
    if (typeof val === "string" && val.length >= 4) {
      masked = masked.split(val).join("***REDACTED***");
    }
  }
  return masked;
}

export function verifyGithubSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret || !rawBody) return false;
  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signatureHeader), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyInternalSecret(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided), "utf8");
  const b = Buffer.from(String(expected), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
