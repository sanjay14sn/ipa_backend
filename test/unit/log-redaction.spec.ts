import {
  LOG_REDACT_PATHS,
  sanitizeLogMessage,
} from '../../src/infrastructure/logging/log-redaction';

describe('LOG_REDACT_PATHS', () => {
  it('redacts auth, cookies, secrets, and common body credentials', () => {
    expect(LOG_REDACT_PATHS).toEqual(
      expect.arrayContaining([
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body.password',
        'req.body.token',
        'req.body.accessToken',
        'req.body.refreshToken',
        'res.headers["set-cookie"]',
      ]),
    );
  });

  it('sanitizes sensitive words in log messages', () => {
    expect(
      sanitizeLogMessage('database password=secret token abc refreshToken=xyz'),
    ).toBe(
      'database password=[REDACTED] token=[REDACTED] abc refreshToken=[REDACTED]',
    );
  });
});
