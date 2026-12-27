const CADDY_ADMIN_URL = (process.env.CADDY_ADMIN_URL || "").trim().replace(/\/+$/, "");
const BASE_DOMAIN = (process.env.BASE_DOMAIN || "").trim().toLowerCase();

function routeIdForSlug(slug) {
  return `campus-route-${slug}`;
}

/**
 * Push or update a dynamic HTTPS route in Caddy Admin API for `<slug>.<BASE_DOMAIN>`.
 * Uses Caddy's `@id` addressing so repeated deployments update cleanly in place.
 */
export async function syncCaddyRoute({ slug, upstream }) {
  if (!CADDY_ADMIN_URL || !BASE_DOMAIN) {
    return { synced: false, reason: "CADDY_ADMIN_URL or BASE_DOMAIN not configured" };
  }

  const routeId = routeIdForSlug(slug);
  const host = `${slug}.${BASE_DOMAIN}`;
  const route = {
    "@id": routeId,
    match: [{ host: [host] }],
    handle: [
      {
        handler: "reverse_proxy",
        upstreams: [{ dial: upstream }],
        headers: {
          request: {
            set: {
              "X-Forwarded-Slug": [slug]
            }
          }
        }
      }
    ],
    terminal: true
  };

  // Try updating existing route by @id first
  const patchRes = await fetch(`${CADDY_ADMIN_URL}/id/${routeId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(route)
  });

  if (patchRes.ok) {
    return { synced: true, host, upstream, action: "updated" };
  }

  // Insert at the front of srv0 routes so it matches before the wildcard fallback route
  const listRes = await fetch(`${CADDY_ADMIN_URL}/config/apps/http/servers/srv0/routes`);
  if (!listRes.ok) {
    const errText = await listRes.text();
    throw new Error(`Caddy Admin API unavailable (${listRes.status}): ${errText}`);
  }

  const routes = await listRes.json();
  const nextRoutes = [route, ...(Array.isArray(routes) ? routes.filter((r) => r["@id"] !== routeId) : [])];
  const putRes = await fetch(`${CADDY_ADMIN_URL}/config/apps/http/servers/srv0/routes`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(nextRoutes)
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`Failed to write Caddy route for ${host} (${putRes.status}): ${errText}`);
  }

  return { synced: true, host, upstream, action: "created" };
}

export async function removeCaddyRoute(slug) {
  if (!CADDY_ADMIN_URL) return false;
  const res = await fetch(`${CADDY_ADMIN_URL}/id/${routeIdForSlug(slug)}`, {
    method: "DELETE"
  });
  return res.ok;
}
