import test from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import {
  encryptSecret,
  decryptSecret,
  packToken,
  unpackToken,
  maskSecrets,
  verifyGithubSignature,
  verifyInternalSecret
} from "../src/config/crypto.js";

const TEST_KEY = crypto.randomBytes(32).toString("hex");

test("AES-256-GCM encryptSecret/decryptSecret round-trip", () => {
  const original = "super-secret-db-password-123!";
  const packed = encryptSecret(original, TEST_KEY);
  assert.ok(packed.encryptedVal && packed.iv && packed.authTag);
  assert.notEqual(packed.encryptedVal, original);
  assert.equal(decryptSecret(packed, TEST_KEY), original);
});

test("packToken/unpackToken round-trip", () => {
  const token = "gho_exampletoken1234567890";
  const packed = packToken(token, TEST_KEY);
  assert.equal(unpackToken(packed, TEST_KEY), token);
});

test("maskSecrets redacts secrets in build logs", () => {
  const log = "Deploying with API_KEY=abcd1234secret and PORT=3000";
  const masked = maskSecrets(log, ["abcd1234secret", "short"]);
  assert.equal(masked, "Deploying with API_KEY=***REDACTED*** and PORT=3000");
});

test("verifyGithubSignature validates HMAC SHA-256 correctly", () => {
  const body = Buffer.from(JSON.stringify({ ref: "refs/heads/main" }));
  const secret = "webhook-test-secret";
  const sig = "sha256=" + crypto.createHmac("sha256", secret).update(body).digest("hex");
  assert.equal(verifyGithubSignature(body, sig, secret), true);
  assert.equal(verifyGithubSignature(body, sig + "0", secret), false);
  assert.equal(verifyGithubSignature(body, "sha256=bad", secret), false);
});

test("verifyInternalSecret performs constant-time comparison", () => {
  assert.equal(verifyInternalSecret("abc123", "abc123"), true);
  assert.equal(verifyInternalSecret("abc123", "abc124"), false);
  assert.equal(verifyInternalSecret("", "abc123"), false);
});
