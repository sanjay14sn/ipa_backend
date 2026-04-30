# E2E workflow tests (`npm run test:e2e`)

## Prerequisites

1. **PostgreSQL** running locally (or set `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`).
2. Create a dedicated database (schema is created via `sequelize.sync({ force: true })`):

```sql
CREATE DATABASE ipa_new_test;
```

3. Optional: override defaults via environment variables (see `test/setup-env.ts`):

- `DB_NAME` — default `ipa_new_test`
- `DB_PASSWORD` — must match your Postgres user
- JWT secrets default to safe dev strings for tests

## Run

```bash
cd ipa-new
set DB_PASSWORD=your_postgres_password   # Windows
npm run test:e2e
```

Tests run **in band** (`--runInBand`) so they do not clobber the same database concurrently.

## What is mocked

- **Razorpay** (`RazorpayGateway`)
- **Redis** (`RedisService`)
- **Mail** (`MailService`)
- **Socket.IO** (`NotificationGateway.emitToUser`)

Everything else uses the real Nest module graph and PostgreSQL.
