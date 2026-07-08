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

function jwtConfig() {
  return {
    franchiseeAccessSecret: required('ACCESS_TOKEN_SECRET'),
    franchiseeRefreshSecret: required('REFRESH_TOKEN_SECRET'),
    adminAccessSecret: required('ADMIN_ACCESS_TOKEN_SECRET'),
    adminRefreshSecret: required('ADMIN_REFRESH_TOKEN_SECRET'),
    courseInstructorAccessSecret: required('CI_ACCESS_TOKEN_SECRET'),
    courseInstructorRefreshSecret: required('CI_REFRESH_TOKEN_SECRET'),
    franchiseeAccessExpires: process.env.ACCESS_TOKEN_EXPIRATION || '15m',
    franchiseeRefreshExpires: process.env.REFRESH_TOKEN_EXPIRATION || '7d',
    adminAccessExpires: process.env.ADMIN_ACCESS_TOKEN_EXPIRATION || '15m',
    adminRefreshExpires: process.env.ADMIN_REFRESH_TOKEN_EXPIRATION || '7d',
    courseInstructorAccessExpires: process.env.CI_ACCESS_TOKEN_EXPIRATION || '15m',
    courseInstructorRefreshExpires: process.env.CI_REFRESH_TOKEN_EXPIRATION || '7d',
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
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  };
}

function mailConfig() {
  return {
    // host: process.env.MAIL_HOST || 'smtp.gmail.com',
    // port: parseInt(process.env.MAIL_PORT || '587', 10),
    // user: required('MAIL_USER'),
    // pass: required('MAIL_PASS'),
    // from: process.env.MAIL_FROM || 'noreply@idealplayabacus.com',
  };
}

export default () => ({
  port: parseInt(process.env.PORT || '5500', 10),
  logging: loggingConfig(),
  frontendTelemetry: frontendTelemetryConfig(),
  cookie: cookieConfig(),
  database: databaseConfig(),
  jwt: jwtConfig(),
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
