# --- IPA single-origin reverse proxy for app.idealplayabacus.com ---
# Browser hits https://app.idealplayabacus.com/       -> Next.js  (:3000)
# Browser hits https://app.idealplayabacus.com/api/*  -> NestJS   (:5500), /api prefix stripped
# Same-origin => sameSite=strict cookies work, no CORS preflight.
#
# NOTE: this file is the HTTP (:80) definition. Run `certbot --nginx` after
# installing it (see deploy/nginx/README.md) and certbot will inject the
# `listen 443 ssl` server block and the http->https redirect in place.

map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    listen [::]:80;
    server_name app.idealplayabacus.com;

    # Allow file uploads (CSV imports, signature images, PDFs)
    client_max_body_size 25m;

    # ── Next.js-owned /api routes ─────────────────────────────────────────
    # These two live in the Next.js app (app/api/*), NOT the NestJS backend.
    # Exact-match locations win over the /api/ prefix below, so they stay on
    # the frontend while every other /api/* request is proxied to the backend.
    location = /api/client-log {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }
    location = /api/csp-report {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
    }

    # ── Backend API (NestJS) ──────────────────────────────────────────────
    # Trailing slash on proxy_pass strips the /api prefix, so the backend
    # (which has no global prefix) sees requests at its root.
    location /api/ {
        proxy_pass http://127.0.0.1:5500/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Connection "";
        # Server-Sent Events (/api/notification/stream etc.) need streaming.
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    # ── Frontend (Next.js) — everything else ──────────────────────────────
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 300s;
    }
}
