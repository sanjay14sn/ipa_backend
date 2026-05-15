# Production Observability

This folder contains the VM logging stack for IPA. The backend and frontend
write structured JSON logs, Promtail ships them to Loki, and Grafana provides
dashboards for API failures, frontend failures, request IDs, routes, status
codes, and error codes.

## Prerequisites

- Docker and Docker Compose on the VM.
- Backend and frontend running under PM2 or systemd.
- Grafana port `3001` open only to trusted IPs or protected behind reverse
  proxy authentication.
- Loki must not be exposed publicly.

## Required Environment

Backend:

```env
LOG_APP_NAME=ipa-backend
LOG_LEVEL=info
LOG_PRETTY=false
FRONTEND_TELEMETRY_ENABLED=true
FRONTEND_TELEMETRY_MAX_MESSAGE_LENGTH=1000
```

Frontend:

```env
LOG_APP_NAME=ipa-frontend
NEXT_PUBLIC_CLIENT_TELEMETRY_ENABLED=true
FRONTEND_TELEMETRY_ENABLED=true
```

## Start the Stack

```bash
cd /path/to/ipa-new/ops/observability
GRAFANA_ADMIN_PASSWORD='strong-password' docker compose up -d
docker compose ps
```

Grafana is available on port `3001`. Loki is available internally at
`http://loki:3100`.

## PM2 Log Setup

```bash
mkdir -p /var/log/ipa
pm2 start dist/main.js --name ipa-backend --log /var/log/ipa/backend.log
pm2 start npm --name ipa-frontend -- start -- --hostname 127.0.0.1 --port 3000 --log /var/log/ipa/frontend.log
```

If you use systemd instead of PM2, write stdout/stderr JSON logs to equivalent
files under `/var/log/ipa`.

## Useful Loki Queries

Search by request ID:

```logql
{app=~"ipa-backend|ipa-frontend"} |= "req_"
```

Find failing APIs:

```logql
sum by (route, statusCode, code) (count_over_time({app="ipa-backend", statusCode=~"4..|5.."}[15m]))
```

Recent backend errors:

```logql
{app="ipa-backend"} | json | level=~"error|fatal"
```

Frontend API failures:

```logql
{app="ipa-frontend"} | json | event="api_failure"
```

Authentication failures:

```logql
{app="ipa-backend"} | json | code=~"UNAUTHORIZED|INVALID_PASSWORD"
```

## Verification

1. Open Grafana and confirm the Loki datasource is healthy.
2. Query `{app="ipa-backend"}` and `{app="ipa-frontend"}`.
3. Trigger a known failed API request and search its `requestId`.
4. Confirm frontend API telemetry and backend error logs can be correlated by
   the same `requestId` when the backend returns one.
