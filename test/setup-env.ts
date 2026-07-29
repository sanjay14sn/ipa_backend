process.env.DB_NAME = process.env.DB_NAME || 'ipa_new_test';
process.env.DB_SYNC = process.env.DB_SYNC || 'true';
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET || 'e2e-session-secret-0123456789abcdef';
// Empty REDIS_URL binds the in-memory session store (see auth.module.ts).
process.env.REDIS_URL = '';
process.env.MAIL_HOST = '';
