# Build context: repository root (.) so file:../.. resolves cleanly.
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json ./package.json
COPY apps/web/package.json apps/web/package-lock.json ./apps/web/

RUN npm ci --prefix apps/web

COPY apps/web ./apps/web

# Empty VITE_API_URL = same-origin requests routed cleanly by Caddy
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run build --prefix apps/web

FROM nginx:1.27-alpine

COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
