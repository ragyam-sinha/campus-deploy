import test from "node:test";
import assert from "node:assert/strict";

process.env.ALWAYS_ON_SLUGS = "campus-deploy,campus-deploy-api";
process.env.CADDY_ADMIN_URL = "http://caddy.test:2019";
process.env.BASE_DOMAIN = "mycampus.duckdns.org";

const { isAlwaysOnSlug } = await import("../src/autoSleep.js");
const { syncCaddyRoute, removeCaddyRoute } = await import("../src/caddyClient.js");
const { buildStaticSiteLocally } = await import("../src/staticBuilder.js");

test("isAlwaysOnSlug exempts configured platform slugs case-insensitively", () => {
  assert.equal(isAlwaysOnSlug("campus-deploy"), true);
  assert.equal(isAlwaysOnSlug("CAMPUS-DEPLOY-API"), true);
  assert.equal(isAlwaysOnSlug("student-todo-app"), false);
});

test("syncCaddyRoute creates a new route when @id does not exist yet", async () => {
  const calls = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || "GET", body: opts.body });
    if (opts.method === "PUT" && url.includes("/id/")) {
      return new Response("not found", { status: 404 });
    }
    if (!opts.method && url.endsWith("/routes")) {
      return new Response(JSON.stringify([{ "@id": "existing-route" }]), { status: 200 });
    }
    if (opts.method === "PUT" && url.endsWith("/routes")) {
      return new Response("", { status: 200 });
    }
    return new Response("", { status: 500 });
  };

  try {
    const res = await syncCaddyRoute({ slug: "demo-api", upstream: "campus-demo-api:8080" });
    assert.equal(res.synced, true);
    assert.equal(res.action, "created");
    assert.equal(res.host, "demo-api.mycampus.duckdns.org");
    const putRoutes = JSON.parse(calls.find((c) => c.method === "PUT" && c.url.endsWith("/routes")).body);
    assert.equal(putRoutes[0]["@id"], "campus-route-demo-api");
    assert.equal(putRoutes[0].handle[0].upstreams[0].dial, "campus-demo-api:8080");
    assert.equal(putRoutes[1]["@id"], "existing-route");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("syncCaddyRoute updates existing @id route in place and removeCaddyRoute deletes it", async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, opts = {}) => {
    if (opts.method === "PUT" || opts.method === "DELETE") {
      return new Response("", { status: 200 });
    }
    return new Response("", { status: 500 });
  };

  try {
    const updated = await syncCaddyRoute({ slug: "demo-api", upstream: "campus-demo-api:8080" });
    assert.equal(updated.synced, true);
    assert.equal(updated.action, "updated");
    assert.equal(await removeCaddyRoute("demo-api"), true);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("buildStaticSiteLocally rejects unsafe slugs and repository names before cloning", async () => {
  await assert.rejects(
    () =>
      buildStaticSiteLocally({
        slug: "../bad slug",
        repoFullName: "owner/repo",
        deploymentId: "123"
      }),
    /Invalid project slug/
  );

  await assert.rejects(
    () =>
      buildStaticSiteLocally({
        slug: "good-slug",
        repoFullName: "not-a-valid-repo; rm -rf /",
        deploymentId: "123"
      }),
    /Invalid repository name/
  );
});
