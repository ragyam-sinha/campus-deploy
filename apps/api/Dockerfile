# Build context: repository root (.) so file:../.. and knowledge-base/ resolve cleanly.
FROM node:22-alpine

WORKDIR /app

# Root manifest satisfies apps/api's "campus-deploy-ai": "file:../.." entry
COPY package.json ./package.json
COPY apps/api/package.json apps/api/package-lock.json ./apps/api/

RUN npm ci --omit=dev --prefix apps/api

COPY apps/api/src ./apps/api/src
COPY knowledge-base ./knowledge-base

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health >/dev/null 2>&1 || exit 1

WORKDIR /app/apps/api
CMD ["node", "src/server.js"]
