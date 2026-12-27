# Vite & React Deployment Pitfalls

## Broken Blank Page on Subpath Deployments (`/sites/{slug}/`)
When deploying a Vite SPA under a subpath like `/sites/my-app/`, absolute asset paths (`/assets/index.js`) return 404.
**Fix:** Pass `--base=/sites/{slug}/` to `vite build`, or configure `base: process.env.VITE_BASE || '/'` in `vite.config.js`. CampusDeploy AI automatically injects `--base` for detected Vite projects.

## Environment Variables Missing in Browser (`VITE_` Prefix)
Vite only exposes environment variables that start with `VITE_` to client-side JavaScript (`import.meta.env.VITE_API_URL`). Variables named `REACT_APP_*` or `API_URL` are `undefined` at runtime.
**Fix:** Rename frontend env keys to start with `VITE_` and re-trigger a build. Never store private database keys or secrets in `VITE_*` variables because they are bundled into public browser JS.

## React Router / TanStack Router "Not Found" on Subpath (`/sites/{slug}/`)
Direct navigation or refreshing `/dashboard` on a static host fails — or renders a router "Not Found" page — when the client router doesn't know it is served under `/sites/{slug}/`.
**Fix:** CampusDeploy AI's static proxy falls back to `index.html` for extension-less routes. Configure your client router to read Vite's `BASE_URL`:
```tsx
// React Router
<BrowserRouter basename={import.meta.env.BASE_URL}>

// TanStack Router
const router = createRouter({ routeTree, basepath: import.meta.env.BASE_URL })
```

## Case-Sensitive Import Failures on Linux CI
Windows and macOS filesystems are case-insensitive, so `import Button from './button'` works locally but fails on Linux (`Could not resolve "./button"`).
**Fix:** Match the exact filename casing in every `import` statement and commit the rename via `git mv`.

## `ERESOLVE unable to resolve dependency tree`
React 19 or older plugins often hit peer dependency conflicts during `npm install` on CI.
**Fix:** Align peer versions in `package.json` or update your install command to `npm install --legacy-peer-deps`.

## TypeScript Errors Blocking `vite build`
Projects with `"build": "tsc && vite build"` fail on unused imports or implicit `any` warnings in strict mode.
**Fix:** Resolve the TypeScript compiler errors reported before `vite build`, or run `npx tsc --noEmit` locally before pushing.
