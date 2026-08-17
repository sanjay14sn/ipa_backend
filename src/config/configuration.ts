import { config } from 'dotenv';

config();

function required(envVar: string): string {
  const v = process.env[envVar];
  if (!v) throw new Error(`${envVar} environment variable is required`);
  return v;
}

function loggingConfig() {
  return {
    appName: process.env.LOG_APP_NAME || 'ipa-backend',
    level:
      process.env.LOG_LEVEL ||
      (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    pretty:
      process.env.LOG_PRETTY === 'true' ||
      process.env.NODE_ENV !== 'production',
  };
}

function frontendTelemetryConfig() {
  return {
    enabled: process.env.FRONTEND_TELEMETRY_ENABLED !== 'false',
    maxMessageLength: parseInt(
      process.env.FRONTEND_TELEMETRY_MAX_MESSAGE_LENGTH || '1000',
      10,
    ),
  };
}

function cookieConfig() {
  return {
    /** Set COOKIE_DOMAIN when API and SPA share a parent domain (e.g. .example.com). Omit for host-only cookies. */
    domain: process.env.COOKIE_DOMAIN?.trim() || undefined,
  };
}

function databaseConfig() {
  const syncEnv = process.env.DB_SYNC?.trim().toLowerCase();
  let sync: boolean;
  if (syncEnv === 'false' || syncEnv === '0' || syncEnv === 'no') {
    sync = false;
  } else if (syncEnv === 'true' || syncEnv === '1' || syncEnv === 'yes') {
    sync = true;
  } else {
    const nodeEnv = process.env.NODE_ENV;
    sync = nodeEnv === 'development' || nodeEnv === undefined || nodeEnv === '';
  }
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'postgres',
    password: required('DB_PASSWORD'),
    name: process.env.DB_NAME || 'ipa_new',
    /**
     * Create missing tables from models (sequelize.sync). In development, defaults on unless DB_SYNC=false.
     * In other NODE_ENV, only when DB_SYNC=true (avoid accidental schema changes on staging/prod).
     */
    sync,
    /** If true, ALTER TABLE to match models (can be destructive). Set DB_SYNC_ALTER=true. */
    syncAlter: process.env.DB_SYNC_ALTER === 'true',
  };
}

function sessionConfig() {
  const secret = required('SESSION_SECRET');
  if (process.env.NODE_ENV === 'production') {
    // A weak or placeholder signing secret is a full auth bypass — refuse to boot.
    if (secret.length < 32) {
      throw new Error(
        'SESSION_SECRET must be at least 32 characters in production (generate: openssl rand -base64 48)',
      );
    }
    if (secret.startsWith('dev-') || secret.startsWith('e2e-')) {
      throw new Error(
        'SESSION_SECRET is a dev placeholder — generate one with: openssl rand -base64 48',
      );
    }
    // Sessions are server-side Redis records (fail-closed); an explicitly
    // disabled store would 503 every authenticated request.
    if (process.env.REDIS_URL !== undefined && !process.env.REDIS_URL.trim()) {
      throw new Error('REDIS_URL must not be empty in production (sessions live in Redis)');
    }
  }
  return {
    secret,
    /** Sliding idle window: each authenticated request re-arms this TTL on the session record. */
    idleMinutes: parseInt(process.env.SESSION_IDLE_MINUTES || '60', 10),
    /** Absolute cap: JWT exp and cookie maxAge. Never re-issued — active users re-login after this. */
    ttlHours: parseInt(process.env.SESSION_TTL_HOURS || '12', 10),
  };
}

function razorpayConfig() {
  return {
    keyId: required('RAZORPAY_KEY_ID'),
    keySecret: required('RAZORPAY_KEY_SECRET'),
    /** Webhook signing secret. Optional — the webhook endpoint returns 503 until it is set. */
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  };
}

function redisConfig() {
  return {
    // `??` (not `||`): an explicitly EMPTY value disables Redis — tests use
    // this to bind the in-memory session store.
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  };
}

/**
 * Comma-separated env list with a default. Mirrors MAIL_ARCHIVE_BCC's
 * semantics: unset → the default; set but EMPTY → the copy is off.
 */
function bccList(envValue: string | undefined, fallback: string[]): string[] {
  if (envValue === undefined) return fallback;
  return envValue
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function mailConfig() {
  return {
    /**
     * Per-category internal BCC copies, resolved by the notification
     * dispatcher from each catalog entry's emailCategory. Uncategorized
     * mail falls back to the partners list; MAIL_ARCHIVE_BCC still covers
     * sends that bypass the dispatcher entirely.
     */
    bccPartners: bccList(process.env.MAIL_BCC_PARTNERS, [
      'contact@playabacusindia.com',
    ]),
    bccCertificates: bccList(process.env.MAIL_BCC_CERTIFICATES, [
      'cert@playabacusindia.com',
    ]),
    bccPayments: bccList(process.env.MAIL_BCC_PAYMENTS, [
      'act@playabacusindia.com',
      'accounts@playabacusindia.com',
    ]),
  };
}

export default () => ({
  port: parseInt(process.env.PORT || '5500', 10),
  logging: loggingConfig(),
  frontendTelemetry: frontendTelemetryConfig(),
  cookie: cookieConfig(),
  database: databaseConfig(),
  session: sessionConfig(),
  razorpay: razorpayConfig(),
  redis: redisConfig(),
  mail: mailConfig(),
  /** Franchisee SPA login link (used in approval emails). */
  franchiseeLoginUrl:
    process.env.FRANCHISEE_LOGIN_URL?.trim() || 'http://localhost:3000/login',
  /** Course-instructor SPA login link (used in CI credential emails). */
  courseInstructorLoginUrl:
    process.env.CI_LOGIN_URL?.trim() || 'http://localhost:3000/ci/login',
});
