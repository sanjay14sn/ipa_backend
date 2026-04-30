process.env.DB_NAME = process.env.DB_NAME || 'ipa_new_test';
process.env.DB_SYNC = process.env.DB_SYNC || 'true';
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || 'e2e-fr-access';
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || 'e2e-fr-refresh';
process.env.ADMIN_ACCESS_TOKEN_SECRET =
  process.env.ADMIN_ACCESS_TOKEN_SECRET || 'e2e-admin-access';
process.env.ADMIN_REFRESH_TOKEN_SECRET =
  process.env.ADMIN_REFRESH_TOKEN_SECRET || 'e2e-admin-refresh';
process.env.REDIS_URL = '';
process.env.MAIL_HOST = '';
