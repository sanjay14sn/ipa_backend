import { config } from 'dotenv';

config();

export default () => ({
  port: parseInt(process.env.PORT || '5500', 10),
  logging: {
    appName: process.env.LOG_APP_NAME || 'ipa-backend',
    level:
      process.env.LOG_LEVEL ||
      (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    pretty:
      process.env.LOG_PRETTY === 'true' ||
      process.env.NODE_ENV !== 'production',
  },
  frontendTelemetry: {
    enabled: process.env.FRONTEND_TELEMETRY_ENABLED !== 'false',
    maxMessageLength: parseInt(
      process.env.FRONTEND_TELEMETRY_MAX_MESSAGE_LENGTH || '1000',
      10,
    ),
  },
  /** Set COOKIE_DOMAIN when API and SPA share a parent domain (e.g. .example.com). Omit for host-only cookies. */
  cookie: {
    domain: process.env.COOKIE_DOMAIN?.trim() || undefined,
  },
  database: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || (() => { throw new Error('DB_PASSWORD environment variable is required'); })(),
    name: process.env.DB_NAME || 'ipa_new',
    /**
     * Create missing tables from models (sequelize.sync). In development, defaults on unless DB_SYNC=false.
     * In other NODE_ENV, only when DB_SYNC=true (avoid accidental schema changes on staging/prod).
     */
    sync: (() => {
      const v = process.env.DB_SYNC?.trim().toLowerCase();
      if (v === 'false' || v === '0' || v === 'no') return false;
      if (v === 'true' || v === '1' || v === 'yes') return true;
      const nodeEnv = process.env.NODE_ENV;
      return nodeEnv === 'development' || nodeEnv === undefined || nodeEnv === '';
    })(),
    /** If true, ALTER TABLE to match models (can be destructive). Set DB_SYNC_ALTER=true. */
    syncAlter: process.env.DB_SYNC_ALTER === 'true',
  },
  jwt: {
    franchiseeAccessSecret:
      process.env.ACCESS_TOKEN_SECRET || (() => { throw new Error('ACCESS_TOKEN_SECRET environment variable is required'); })(),
    franchiseeRefreshSecret:
      process.env.REFRESH_TOKEN_SECRET || (() => { throw new Error('REFRESH_TOKEN_SECRET environment variable is required'); })(),
    adminAccessSecret:
      process.env.ADMIN_ACCESS_TOKEN_SECRET || (() => { throw new Error('ADMIN_ACCESS_TOKEN_SECRET environment variable is required'); })(),
    adminRefreshSecret:
      process.env.ADMIN_REFRESH_TOKEN_SECRET || (() => { throw new Error('ADMIN_REFRESH_TOKEN_SECRET environment variable is required'); })(),
    courseInstructorAccessSecret:
      process.env.CI_ACCESS_TOKEN_SECRET || (() => { throw new Error('CI_ACCESS_TOKEN_SECRET environment variable is required'); })(),
    courseInstructorRefreshSecret:
      process.env.CI_REFRESH_TOKEN_SECRET || (() => { throw new Error('CI_REFRESH_TOKEN_SECRET environment variable is required'); })(),
    franchiseeAccessExpires: process.env.ACCESS_TOKEN_EXPIRATION || '15m',
    franchiseeRefreshExpires: process.env.REFRESH_TOKEN_EXPIRATION || '7d',
    adminAccessExpires: process.env.ADMIN_ACCESS_TOKEN_EXPIRATION || '15m',
    adminRefreshExpires: process.env.ADMIN_REFRESH_TOKEN_EXPIRATION || '7d',
    courseInstructorAccessExpires:
      process.env.CI_ACCESS_TOKEN_EXPIRATION || '15m',
    courseInstructorRefreshExpires:
      process.env.CI_REFRESH_TOKEN_EXPIRATION || '7d',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || (() => { throw new Error('RAZORPAY_KEY_ID environment variable is required'); })(),
    keySecret: process.env.RAZORPAY_KEY_SECRET || (() => { throw new Error('RAZORPAY_KEY_SECRET environment variable is required'); })(),
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
  mail: {
    // host: process.env.MAIL_HOST || 'smtp.gmail.com',
    // port: parseInt(process.env.MAIL_PORT || '587', 10),
    // user: process.env.MAIL_USER || (() => { throw new Error('MAIL_USER environment variable is required'); })(),
    // pass: process.env.MAIL_PASS || (() => { throw new Error('MAIL_PASS environment variable is required'); })(),
    // from: process.env.MAIL_FROM || 'noreply@idealplayabacus.com',
  },
  /** Franchisee SPA login link (used in approval emails). */
  franchiseeLoginUrl:
    process.env.FRANCHISEE_LOGIN_URL?.trim() || 'http://localhost:3000/login',
  /** Course-instructor SPA login link (used in CI credential emails). */
  courseInstructorLoginUrl:
    process.env.CI_LOGIN_URL?.trim() || 'http://localhost:3000/ci/login',
});
