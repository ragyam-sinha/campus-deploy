# Build context: repository root (.) so file:../.. resolves cleanly.
FROM node:22-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends git curl ca-certificates docker.io \
  && rm -rf /var/lib/apt/lists/*

# Install Railpack CLI for automatic backend containerization (best-effort multi-arch)
RUN curl -sSL https://railpack.com/install.sh | sh || echo "WARN: railpack install skipped"

WORKDIR /app

COPY package.json ./package.json
COPY apps/backend-worker/package.json apps/backend-worker/package-lock.json ./apps/backend-worker/

RUN npm ci --omit=dev --prefix apps/backend-worker

COPY apps/backend-worker/src ./apps/backend-worker/src

ENV NODE_ENV=production

WORKDIR /app/apps/backend-worker
CMD ["node", "src/worker.js"]
