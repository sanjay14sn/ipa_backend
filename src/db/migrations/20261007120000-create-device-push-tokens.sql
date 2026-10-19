CREATE TABLE IF NOT EXISTS device_push_tokens (
  id SERIAL PRIMARY KEY,
  "recipientType" VARCHAR(32) NOT NULL,
  "recipientId" INTEGER NOT NULL,
  token TEXT NOT NULL,
  platform VARCHAR(16) NOT NULL DEFAULT 'android',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS device_push_tokens_token_unique
  ON device_push_tokens (token);

CREATE INDEX IF NOT EXISTS device_push_tokens_recipient
  ON device_push_tokens ("recipientType", "recipientId");
