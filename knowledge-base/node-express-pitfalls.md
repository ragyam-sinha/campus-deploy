# Node.js & Express Deployment Pitfalls

## Hardcoded Port Instead of `process.env.PORT`
Cloud platforms and CampusDeploy AI's backend worker inject a dynamic `PORT` environment variable. Hardcoding `app.listen(3000)` causes health checks to time out.
**Fix:** Always bind to `process.env.PORT`:
```js
const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => console.log(`Listening on ${PORT}`));
```

## Binding to `localhost` Instead of `0.0.0.0`
Inside Docker containers, binding to `127.0.0.1` or `localhost` blocks external reverse proxy connections.
**Fix:** Pass `"0.0.0.0"` as the host argument to `app.listen(PORT, "0.0.0.0")`.

## Missing `start` Script in `package.json`
Auto-containerization (Railpack) expects a `start` script in `package.json` for Node.js backends.
**Fix:** Add `"start": "node src/index.js"` (or your actual entrypoint file) under `"scripts"`.

## CORS Errors Between Frontend and API
If your React frontend is hosted on Vercel or `/sites/{slug}/` and calls an Express API on a different origin, browsers block requests unless CORS explicitly allows the frontend origin.
**Fix:** Configure `cors({ origin: process.env.FRONTEND_URL, credentials: true })`. Avoid `origin: "*"` when using cookies or `Authorization` headers.

## `Cannot find module` (ESM vs CommonJS)
Mixing `import` syntax without `"type": "module"` in `package.json`, or omitting `.js` extensions on relative ESM imports, crashes Node at startup.
**Fix:** Either set `"type": "module"` and include `.js` on relative imports, or use CommonJS `require()`.

## `npm ci` Fails Because `package-lock.json` Is Missing
Strict CI installs using `npm ci` fail if `package-lock.json` is gitignored or out of sync with `package.json`.
**Fix:** Run `npm install` locally, commit `package-lock.json`, and push to GitHub.

## `pnpm: not found` or `yarn: not found` During Build
A monorepo or project script calls `pnpm` (e.g., `pnpm --filter web build`) or `yarn`, but the build runner did not have that package manager installed or defaulted to `npm install`.
**Fix:** Commit `pnpm-lock.yaml` (CampusDeploy's builder auto-detects `pnpm-lock.yaml` and runs `pnpm install` with pnpm enabled on Node 22), or switch the root `build` script to standard `npm run build` / install `pnpm` globally:
```bash
corepack enable && corepack prepare pnpm@latest --activate
```

## `EBADENGINE Unsupported engine` (Node Version Mismatch)
Dependencies such as `concurrently@10+` or `chalk@6+` require Node.js `>=22`, while older runners default to Node 20 and print `EBADENGINE` warnings or fail during install.
**Fix:** Upgrade the build runner to Node.js 22+ and specify your engine version in `package.json`:
```json
"engines": { "node": ">=22" }
```
