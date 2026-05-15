export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.body.password',
  'req.body.token',
  'req.body.accessToken',
  'req.body.refreshToken',
  'req.body.plainPassword',
  'req.body.currentPassword',
  'req.body.newPassword',
  'res.headers["set-cookie"]',
];

const SENSITIVE_WORDS = [
  'authorization',
  'cookie',
  'password',
  'secret',
  'token',
  'accessToken',
  'refreshToken',
  'plainPassword',
  'currentPassword',
  'newPassword',
];

export function sanitizeLogMessage(message: string): string {
  return SENSITIVE_WORDS.reduce(
    (value, word) =>
      value.replace(new RegExp(`${word}([^\\s]*)`, 'gi'), `${word}=[REDACTED]`),
    message,
  );
}
