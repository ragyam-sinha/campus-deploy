# Custom Caddy build with DuckDNS DNS-01 challenge plugin for wildcard HTTPS
FROM caddy:2.9-builder AS builder

RUN xcaddy build \
    --with github.com/caddy-dns/duckdns

FROM caddy:2.9-alpine

COPY --from=builder /usr/bin/caddy /usr/bin/caddy
COPY Caddyfile /etc/caddy/Caddyfile

EXPOSE 80 443 2019
