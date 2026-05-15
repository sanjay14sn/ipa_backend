# Production Observability, Error Content, and Notification Content Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add production-grade backend/API logging, browser-side frontend telemetry, searchable VM observability, and stable user-friendly error/notification content across the backend and frontend.

**Architecture:** The NestJS backend becomes the source of truth for request IDs, API error contracts, server logs, and notification content. The Next.js frontend consumes stable backend contracts, maps all error and notification codes into friendly UI content, and sends sanitized browser telemetry to a local API route. The VM runs Promtail, Loki, and Grafana so API failures, frontend API failures, notification failures, status codes, routes, latency, and request IDs can be searched, dashboarded, and alerted on.

**Tech Stack:** NestJS 11, Next.js 16, Axios, TanStack Query, TypeScript, Jest, Node test runner, `nestjs-pino`, `pino`, `pino-http`, `pino-pretty`, Docker Compose, Promtail, Loki, Grafana, PM2 or systemd on a Linux VM.

---

## Important Repository Notes

- Backend repo: `C:\Users\Administrator\Desktop\IPA\ipa-new`
- Frontend repo: `C:\Users\Administrator\Desktop\IPA\IPA-frontend`
- Existing worktrees are dirty. Do not revert or overwrite unrelated changes, especially the current student lifecycle changes in both repos.
- Backend `AGENTS.md` requires GitNexus impact analysis before editing existing symbols. Before changing any function/class/method below, run the relevant `gitnexus_impact` call and record the risk in the implementation notes.
- Backend GitNexus index was observed as stale in planning, so use GitNexus for orientation and confirm every edit against source files.
- This plan intentionally keeps all monitoring self-hosted for v1. Sentry/OpenTelemetry can be added later after the log/error contracts are stable.

---

## File Map

### Backend files in `ipa-new`

| Path | Responsibility | Action |
|---|---|---|
| `package.json` | Backend dependencies/scripts | Modify: add pino logger packages |
| `src/config/configuration.ts` | Runtime config | Modify: add `logging` and `frontendTelemetry` config |
| `src/main.ts` | Nest bootstrap | Modify: register logger, request context, global filter/interceptor wiring |
| `src/infrastructure/logging/app-logger.module.ts` | Pino module setup | Create |
| `src/infrastructure/logging/log-redaction.ts` | Redaction config shared by logger setup | Create |
| `src/infrastructure/logging/request-context.middleware.ts` | Request ID generation/propagation | Create |
| `src/infrastructure/logging/request-context.ts` | Request context types/helpers | Create |
| `src/infrastructure/middleware/logger.middleware.ts` | Current `console.log` request logger | Delete or stop registering after replacement |
| `src/shared-kernel/errors/error-catalog.ts` | Canonical public error definitions | Create |
| `src/shared-kernel/errors/error-codes.ts` | Existing error definitions | Modify: re-export/bridge catalog |
| `src/shared-kernel/errors/error-exception.ts` | Domain exception class | Modify: preserve `code`, `title`, `publicMessage`, `details` |
| `src/infrastructure/filters/http-exception.filter.ts` | API error envelope + error logs | Modify |
| `src/infrastructure/interceptors/response.interceptor.ts` | Success envelope | Modify: include `requestId` |
| `src/modules/communications/domain/notification-types.ts` | Stable notification type enum | Create |
| `src/modules/communications/domain/notification-content.ts` | Notification title/body/action builders | Create |
| `src/modules/communications/application/dto/send-notification.dto.ts` | Notification input contract | Modify: typed notification type + optional action |
| `src/modules/communications/application/services/notification.service.ts` | Notification persistence + SSE emit | Modify: resolve content from catalog |
| `src/modules/communications/application/listeners/notification.listener.ts` | Domain event to notification mapping | Modify: use content builders, log failures |
| `src/modules/communications/domain/entities/notification.entity.ts` | Notification domain props | Modify: include optional action metadata if persisted in `metadata` |
| `test/unit/error-catalog.spec.ts` | Error catalog contract tests | Create |
| `test/unit/error-exception.spec.ts` | Error exception tests | Create |
| `test/unit/http-exception-filter.spec.ts` | Filter envelope/logging tests | Create |
| `test/unit/notification-content.spec.ts` | Notification content tests | Create |

### Frontend files in `IPA-frontend`

| Path | Responsibility | Action |
|---|---|---|
| `lib/error-utils.ts` | Error extraction and UI messages | Modify |
| `lib/axios.ts` | API client, refresh flow, request IDs | Modify |
| `components/providers/query-provider.tsx` | Global React Query errors | Modify |
| `lib/client-telemetry.ts` | Browser telemetry helpers | Create |
| `components/providers/client-telemetry-provider.tsx` | Runtime error/unhandled rejection listener | Create |
| `app/api/client-log/route.ts` | Server-side frontend log ingestion | Create |
| `app/layout.tsx` | Provider registration | Modify |
| `lib/notification.types.ts` | Frontend notification contracts | Modify |
| `services/notification.service.ts` | Notification row/SSE mapping | Modify |
| `context/notification-context.tsx` | Realtime notification toast content | Modify |
| `components/shared/notification-bell.tsx` | Notification display and routing | Modify |
| `lib/error-utils.test.ts` | Error utility tests | Create or extend existing test setup |
| `lib/notification-content.test.ts` | Notification mapping tests | Create |
| `.env.local.example` | Public config docs | Modify |

### Ops files in `ipa-new`

| Path | Responsibility | Action |
|---|---|---|
| `ops/observability/docker-compose.yml` | Loki/Grafana/Promtail stack | Create |
| `ops/observability/loki-config.yml` | Loki retention/config | Create |
| `ops/observability/promtail-config.yml` | Log scrape config | Create |
| `ops/observability/grafana/provisioning/datasources/loki.yml` | Grafana datasource provisioning | Create |
| `ops/observability/grafana/provisioning/dashboards/dashboards.yml` | Dashboard provisioning | Create |
| `ops/observability/grafana/dashboards/ipa-api-overview.json` | API dashboard | Create |
| `ops/observability/grafana/dashboards/ipa-frontend-overview.json` | Frontend telemetry dashboard | Create |
| `ops/observability/README.md` | VM deployment and usage guide | Create |

---

## Task 1: Backend Logging Dependencies and Config

**Files:**
- Modify: `package.json`
- Modify: `src/config/configuration.ts`
- Create: `src/infrastructure/logging/log-redaction.ts`
- Create: `src/infrastructure/logging/app-logger.module.ts`
- Test: `test/unit/log-redaction.spec.ts`

- [ ] **Step 1: Run GitNexus impact for config/bootstrap symbols**

```bash
# From repo root: C:\Users\Administrator\Desktop\IPA\ipa-new
# Use MCP/tooling, not shell, when available:
gitnexus_impact({ repo: "IPA-back", target: "configuration", file_path: "src/config/configuration.ts", direction: "upstream" })
gitnexus_impact({ repo: "IPA-back", target: "bootstrap", file_path: "src/main.ts", direction: "upstream" })
```

Expected: Record direct callers/processes in implementation notes. If risk is HIGH or CRITICAL, pause and report before editing.

- [ ] **Step 2: Add logger dependencies**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npm install nestjs-pino pino pino-http
npm install -D pino-pretty
```

Expected: `package.json` and lockfile update with logger packages.

- [ ] **Step 3: Write redaction test**

Create `test/unit/log-redaction.spec.ts`:

```typescript
import { LOG_REDACT_PATHS } from '../../src/infrastructure/logging/log-redaction';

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
});
```

- [ ] **Step 4: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/log-redaction.spec.ts --no-coverage
```

Expected: FAIL because `log-redaction.ts` does not exist.

- [ ] **Step 5: Create `log-redaction.ts`**

```typescript
// src/infrastructure/logging/log-redaction.ts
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
```

- [ ] **Step 6: Extend `configuration.ts`**

Add this top-level config block:

```typescript
  logging: {
    appName: process.env.LOG_APP_NAME || 'ipa-backend',
    level: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
    pretty: process.env.LOG_PRETTY === 'true' || process.env.NODE_ENV !== 'production',
  },
  frontendTelemetry: {
    enabled: process.env.FRONTEND_TELEMETRY_ENABLED !== 'false',
    maxMessageLength: parseInt(process.env.FRONTEND_TELEMETRY_MAX_MESSAGE_LENGTH || '1000', 10),
  },
```

- [ ] **Step 7: Create `app-logger.module.ts`**

```typescript
// src/infrastructure/logging/app-logger.module.ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { LOG_REDACT_PATHS } from './log-redaction';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const pretty = config.get<boolean>('logging.pretty');
        const level = config.get<string>('logging.level') ?? 'info';
        const appName = config.get<string>('logging.appName') ?? 'ipa-backend';

        return {
          pinoHttp: {
            level,
            redact: {
              paths: LOG_REDACT_PATHS,
              censor: '[REDACTED]',
            },
            customProps: () => ({
              app: appName,
              env: process.env.NODE_ENV ?? 'development',
            }),
            transport: pretty
              ? {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    colorize: true,
                    translateTime: 'SYS:standard',
                  },
                }
              : undefined,
          },
        };
      },
    }),
  ],
  exports: [LoggerModule],
})
export class AppLoggerModule {}
```

- [ ] **Step 8: Import logger module in `AppModule`**

In `src/app.module.ts`, add:

```typescript
import { AppLoggerModule } from './infrastructure/logging/app-logger.module';
```

Then add `AppLoggerModule` immediately after `ConfigModule.forRoot(...)` in `imports`.

- [ ] **Step 9: Run test and build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/log-redaction.spec.ts --no-coverage
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json src/config/configuration.ts src/app.module.ts src/infrastructure/logging test/unit/log-redaction.spec.ts
git commit -m "feat(logging): add structured backend logger configuration"
```

---

## Task 2: Backend Request ID Context

**Files:**
- Create: `src/infrastructure/logging/request-context.ts`
- Create: `src/infrastructure/logging/request-context.middleware.ts`
- Modify: `src/main.ts`
- Test: `test/unit/request-context.middleware.spec.ts`

- [ ] **Step 1: Write failing middleware test**

```typescript
// test/unit/request-context.middleware.spec.ts
import { RequestContextMiddleware } from '../../src/infrastructure/logging/request-context.middleware';

describe('RequestContextMiddleware', () => {
  it('uses incoming x-request-id and mirrors it to the response', () => {
    const middleware = new RequestContextMiddleware();
    const req: any = {
      headers: { 'x-request-id': 'req_existing' },
      method: 'GET',
      originalUrl: '/admin/orders',
    };
    const res: any = { setHeader: jest.fn() };
    const next = jest.fn();

    middleware.use(req, res, next);

    expect(req.requestId).toBe('req_existing');
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', 'req_existing');
    expect(next).toHaveBeenCalled();
  });

  it('generates request id when the client does not send one', () => {
    const middleware = new RequestContextMiddleware();
    const req: any = { headers: {}, method: 'POST', originalUrl: '/login' };
    const res: any = { setHeader: jest.fn() };

    middleware.use(req, res, jest.fn());

    expect(req.requestId).toMatch(/^req_/);
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', req.requestId);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/request-context.middleware.spec.ts --no-coverage
```

Expected: FAIL because middleware does not exist.

- [ ] **Step 3: Create request context helper**

```typescript
// src/infrastructure/logging/request-context.ts
import type { Request } from 'express';

export interface RequestWithContext extends Request {
  requestId?: string;
}

export function getRequestId(req: Request | RequestWithContext): string | undefined {
  return (req as RequestWithContext).requestId;
}
```

- [ ] **Step 4: Create request context middleware**

```typescript
// src/infrastructure/logging/request-context.middleware.ts
import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Response } from 'express';
import type { RequestWithContext } from './request-context';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: RequestWithContext, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    const requestId =
      typeof incoming === 'string' && incoming.trim()
        ? incoming.trim()
        : `req_${randomUUID()}`;

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
  }
}
```

- [ ] **Step 5: Register middleware in `main.ts`**

In `src/main.ts`, import and register before CORS/static/global pipes:

```typescript
import { RequestContextMiddleware } from './infrastructure/logging/request-context.middleware';
```

After `app.use(cookieParser());`, add:

```typescript
  const requestContext = app.get(RequestContextMiddleware, { strict: false });
  app.use(requestContext.use.bind(requestContext));
```

If `app.get(...)` cannot resolve the middleware, instantiate directly:

```typescript
  const requestContext = new RequestContextMiddleware();
  app.use(requestContext.use.bind(requestContext));
```

Use the direct instantiation if the build complains about provider resolution.

- [ ] **Step 6: Run test and build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/request-context.middleware.spec.ts --no-coverage
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/infrastructure/logging/request-context.ts src/infrastructure/logging/request-context.middleware.ts src/main.ts test/unit/request-context.middleware.spec.ts
git commit -m "feat(logging): propagate request IDs through backend responses"
```

---

## Task 3: Backend Error Catalog and ErrorException Contract

**Files:**
- Create: `src/shared-kernel/errors/error-catalog.ts`
- Modify: `src/shared-kernel/errors/error-codes.ts`
- Modify: `src/shared-kernel/errors/error-exception.ts`
- Test: `test/unit/error-catalog.spec.ts`
- Test: `test/unit/error-exception.spec.ts`

- [ ] **Step 1: Run GitNexus impact**

```bash
gitnexus_impact({ repo: "IPA-back", target: "ErrorException", file_path: "src/shared-kernel/errors/error-exception.ts", direction: "upstream", maxDepth: 2 })
```

Expected: Record affected direct callers. This is a shared symbol; if risk is HIGH/CRITICAL, report before editing.

- [ ] **Step 2: Write catalog test**

```typescript
// test/unit/error-catalog.spec.ts
import {
  ERROR_CATALOG,
  getErrorDefinition,
} from '../../src/shared-kernel/errors/error-catalog';

describe('ERROR_CATALOG', () => {
  it('contains core auth, validation, not found, and internal error definitions', () => {
    expect(ERROR_CATALOG.UNAUTHORIZED).toMatchObject({
      status: 401,
      title: 'Authentication required',
    });
    expect(ERROR_CATALOG.VALIDATION_FAILED).toMatchObject({
      status: 400,
      title: 'Please check your input',
    });
    expect(ERROR_CATALOG.INTERNAL_SERVER_ERROR).toMatchObject({
      status: 500,
      logLevel: 'error',
    });
  });

  it('falls back to BAD_REQUEST for unknown codes requested through getErrorDefinition', () => {
    expect(getErrorDefinition('DOES_NOT_EXIST')).toBe(ERROR_CATALOG.BAD_REQUEST);
  });
});
```

- [ ] **Step 3: Write ErrorException test**

```typescript
// test/unit/error-exception.spec.ts
import { ErrorException } from '../../src/shared-kernel/errors/error-exception';

describe('ErrorException', () => {
  it('preserves code, title, public message, and status', () => {
    const err = new ErrorException('STUDENT_NOT_FOUND');
    expect(err.getStatus()).toBe(404);
    expect(err.code).toBe('STUDENT_NOT_FOUND');
    expect(err.title).toBe('Student not found');
    expect(err.publicMessage).toBe('We could not find that student.');
  });

  it('allows safe details without exposing private data', () => {
    const err = new ErrorException('VALIDATION_FAILED', {
      details: { fields: { email: ['Enter a valid email address.'] } },
    });
    expect(err.details).toEqual({
      fields: { email: ['Enter a valid email address.'] },
    });
  });
});
```

- [ ] **Step 4: Run tests to verify they fail**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/error-catalog.spec.ts test/unit/error-exception.spec.ts --no-coverage
```

Expected: FAIL because catalog/contract is not implemented.

- [ ] **Step 5: Create error catalog**

```typescript
// src/shared-kernel/errors/error-catalog.ts
export type ErrorSeverity = 'info' | 'warning' | 'error' | 'critical';
export type ErrorLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface ErrorDefinition {
  status: number;
  title: string;
  message: string;
  severity: ErrorSeverity;
  logLevel: ErrorLogLevel;
}

export const ERROR_CATALOG = {
  BAD_REQUEST: {
    status: 400,
    title: 'Request could not be completed',
    message: 'Please check the request and try again.',
    severity: 'warning',
    logLevel: 'warn',
  },
  VALIDATION_FAILED: {
    status: 400,
    title: 'Please check your input',
    message: 'Some fields need attention before you can continue.',
    severity: 'warning',
    logLevel: 'warn',
  },
  UNAUTHORIZED: {
    status: 401,
    title: 'Authentication required',
    message: 'Please sign in again to continue.',
    severity: 'warning',
    logLevel: 'warn',
  },
  FORBIDDEN: {
    status: 403,
    title: 'Permission denied',
    message: 'You do not have permission to perform this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  NOT_FOUND: {
    status: 404,
    title: 'Record not found',
    message: 'We could not find the requested record.',
    severity: 'info',
    logLevel: 'warn',
  },
  INTERNAL_SERVER_ERROR: {
    status: 500,
    title: 'Something went wrong',
    message: 'Something went wrong on our side. Please try again or contact support.',
    severity: 'error',
    logLevel: 'error',
  },
  INVALID_PASSWORD: {
    status: 401,
    title: 'Invalid credentials',
    message: 'The username or password is incorrect.',
    severity: 'warning',
    logLevel: 'warn',
  },
  ADMIN_NOT_FOUND: {
    status: 404,
    title: 'Admin not found',
    message: 'We could not find that admin account.',
    severity: 'info',
    logLevel: 'warn',
  },
  FRANCHISEE_NOT_FOUND: {
    status: 404,
    title: 'Franchisee not found',
    message: 'We could not find that franchisee.',
    severity: 'info',
    logLevel: 'warn',
  },
  FRANCHISE_NOT_FOUND: {
    status: 404,
    title: 'Franchise not found',
    message: 'We could not find that franchise.',
    severity: 'info',
    logLevel: 'warn',
  },
  STUDENT_NOT_FOUND: {
    status: 404,
    title: 'Student not found',
    message: 'We could not find that student.',
    severity: 'info',
    logLevel: 'warn',
  },
  ORDER_NOT_FOUND: {
    status: 404,
    title: 'Order not found',
    message: 'We could not find that order.',
    severity: 'info',
    logLevel: 'warn',
  },
  INSUFFICIENT_STOCK: {
    status: 400,
    title: 'Insufficient stock',
    message: 'There is not enough stock to complete this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  INVALID_STATE: {
    status: 400,
    title: 'Action is not available',
    message: 'This action is not available in the current state.',
    severity: 'warning',
    logLevel: 'warn',
  },
  PAYMENT_REQUIRED: {
    status: 400,
    title: 'Payment required',
    message: 'Payment must be completed before this action.',
    severity: 'warning',
    logLevel: 'warn',
  },
  CONFLICT: {
    status: 409,
    title: 'Already exists',
    message: 'This action conflicts with existing data.',
    severity: 'warning',
    logLevel: 'warn',
  },
} as const satisfies Record<string, ErrorDefinition>;

export type ErrorCode = keyof typeof ERROR_CATALOG;

export function getErrorDefinition(code: string): ErrorDefinition {
  return ERROR_CATALOG[code as ErrorCode] ?? ERROR_CATALOG.BAD_REQUEST;
}
```

- [ ] **Step 6: Bridge existing `error-codes.ts`**

Replace `src/shared-kernel/errors/error-codes.ts` with:

```typescript
import { ERROR_CATALOG } from './error-catalog';

export const ERROR_CODES: Record<string, { status: number; message: string }> =
  Object.fromEntries(
    Object.entries(ERROR_CATALOG).map(([code, def]) => [
      code,
      { status: def.status, message: def.message },
    ]),
  );
```

- [ ] **Step 7: Update `ErrorException`**

Replace `src/shared-kernel/errors/error-exception.ts` with:

```typescript
import { HttpException } from '@nestjs/common';
import {
  type ErrorCode,
  type ErrorDefinition,
  getErrorDefinition,
} from './error-catalog';

export interface ErrorExceptionOptions {
  message?: string;
  title?: string;
  status?: number;
  details?: Record<string, unknown>;
}

export class ErrorException extends HttpException {
  readonly code: ErrorCode | string;
  readonly title: string;
  readonly publicMessage: string;
  readonly details?: Record<string, unknown>;
  readonly definition: ErrorDefinition;

  constructor(
    code: ErrorCode | string,
    messageOrOptions?: string | ErrorExceptionOptions,
    overrideStatus?: number,
  ) {
    const def = getErrorDefinition(code);
    const options =
      typeof messageOrOptions === 'string'
        ? { message: messageOrOptions, status: overrideStatus }
        : (messageOrOptions ?? {});

    const title = options.title ?? def.title;
    const publicMessage = options.message ?? def.message;
    const status = options.status ?? overrideStatus ?? def.status;

    super(
      {
        code,
        title,
        message: publicMessage,
        details: options.details,
      },
      status,
    );

    this.code = code;
    this.title = title;
    this.publicMessage = publicMessage;
    this.details = options.details;
    this.definition = def;
  }
}
```

- [ ] **Step 8: Run tests**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/error-catalog.spec.ts test/unit/error-exception.spec.ts --no-coverage
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 9: Commit**

```bash
git add src/shared-kernel/errors/error-catalog.ts src/shared-kernel/errors/error-codes.ts src/shared-kernel/errors/error-exception.ts test/unit/error-catalog.spec.ts test/unit/error-exception.spec.ts
git commit -m "feat(errors): add user-facing error catalog and exception contract"
```

---

## Task 4: HTTP Exception Filter and Success Envelope Request IDs

**Files:**
- Modify: `src/infrastructure/filters/http-exception.filter.ts`
- Modify: `src/infrastructure/interceptors/response.interceptor.ts`
- Test: `test/unit/http-exception-filter.spec.ts`

- [ ] **Step 1: Run GitNexus impact**

```bash
gitnexus_impact({ repo: "IPA-back", target: "HttpExceptionFilter", file_path: "src/infrastructure/filters/http-exception.filter.ts", direction: "upstream", maxDepth: 2 })
gitnexus_impact({ repo: "IPA-back", target: "ResponseInterceptor", file_path: "src/infrastructure/interceptors/response.interceptor.ts", direction: "upstream", maxDepth: 2 })
```

- [ ] **Step 2: Write filter test**

```typescript
// test/unit/http-exception-filter.spec.ts
import { HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from '../../src/infrastructure/filters/http-exception.filter';
import { ErrorException } from '../../src/shared-kernel/errors/error-exception';

function createHost(exception: unknown) {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const req: any = {
    method: 'GET',
    originalUrl: '/admin/students/999',
    url: '/admin/students/999',
    requestId: 'req_test',
    user: { id: 1, role: 'admin' },
  };
  const res: any = { status };
  return {
    req,
    res,
    json,
    status,
    host: {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
    } as any,
  };
}

describe('HttpExceptionFilter', () => {
  it('returns stable friendly error envelope for ErrorException', () => {
    const filter = new HttpExceptionFilter();
    const ctx = createHost(new ErrorException('STUDENT_NOT_FOUND'));

    filter.catch(new ErrorException('STUDENT_NOT_FOUND'), ctx.host);

    expect(ctx.status).toHaveBeenCalledWith(404);
    expect(ctx.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 404,
      code: 'STUDENT_NOT_FOUND',
      title: 'Student not found',
      message: 'We could not find that student.',
      requestId: 'req_test',
    });
  });

  it('redacts internal errors from response', () => {
    const filter = new HttpExceptionFilter();
    const ctx = createHost(new Error('database password leaked'));

    filter.catch(new Error('database password leaked'), ctx.host);

    expect(ctx.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(ctx.json).toHaveBeenCalledWith({
      success: false,
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      title: 'Something went wrong',
      message: 'Something went wrong on our side. Please try again or contact support.',
      requestId: 'req_test',
    });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/http-exception-filter.spec.ts --no-coverage
```

Expected: FAIL because current filter does not return code/title/requestId.

- [ ] **Step 4: Replace filter response logic**

Implement this response shape in `HttpExceptionFilter.catch()`:

```typescript
const body: {
  success: false;
  statusCode: number;
  code: string;
  title: string;
  message: string;
  requestId?: string;
  details?: Record<string, unknown>;
} = {
  success: false,
  statusCode: status,
  code,
  title,
  message,
  requestId,
};

if (details && status < 500) {
  body.details = details;
}

res.status(status).json(body);
```

Behavior requirements:
- `ErrorException` uses its `code`, `title`, `publicMessage`, and `details`.
- Nest validation `BadRequestException` with message array maps to `VALIDATION_FAILED`.
- Other `HttpException` maps to its status plus safe title/message.
- Non-HTTP errors map to `INTERNAL_SERVER_ERROR`.
- Log payload includes `requestId`, `method`, `path`, `statusCode`, `code`, `userId`, `userRole`, and stack only in logs.
- Never include stack traces in API JSON.

- [ ] **Step 5: Include request ID in success envelope**

Update `ResponseInterceptor` so non-SSE success responses become:

```typescript
{
  success: true,
  data,
  requestId: req.requestId,
}
```

Keep the existing SSE bypass.

- [ ] **Step 6: Run tests and build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/http-exception-filter.spec.ts --no-coverage
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/infrastructure/filters/http-exception.filter.ts src/infrastructure/interceptors/response.interceptor.ts test/unit/http-exception-filter.spec.ts
git commit -m "feat(errors): return stable API error envelopes with request IDs"
```

---

## Task 5: Frontend Error Mapping and Request ID Handling

**Files:**
- Modify: `../IPA-frontend/lib/error-utils.ts`
- Modify: `../IPA-frontend/lib/axios.ts`
- Modify: `../IPA-frontend/components/providers/query-provider.tsx`
- Test: `../IPA-frontend/lib/error-utils.test.ts`

- [ ] **Step 1: Write frontend error utility tests**

Create `C:\Users\Administrator\Desktop\IPA\IPA-frontend\lib\error-utils.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractErrorCode,
  extractErrorMessage,
  getUserFriendlyMessage,
} from './error-utils.ts';

function axiosLike(data: unknown, status = 400) {
  return {
    response: {
      status,
      statusText: 'Bad Request',
      data,
      headers: { 'x-request-id': 'req_123' },
    },
    message: 'Request failed',
  };
}

describe('error-utils', () => {
  it('uses backend title and message instead of raw code', () => {
    const error = axiosLike({
      success: false,
      code: 'STUDENT_NOT_FOUND',
      title: 'Student not found',
      message: 'We could not find that student.',
      requestId: 'req_123',
    });
    assert.equal(extractErrorCode(error), 'STUDENT_NOT_FOUND');
    assert.equal(extractErrorMessage(error), 'We could not find that student.');
    assert.equal(getUserFriendlyMessage(error), 'We could not find that student.');
  });

  it('maps network errors to friendly copy', () => {
    const error = { code: 'NETWORK_ERROR', message: 'Network Error' };
    assert.equal(
      getUserFriendlyMessage(error),
      'Could not reach the server. Please check your connection and try again.',
    );
  });
});
```

- [ ] **Step 2: Add a test script if needed**

If no general Node test script exists, add this to `IPA-frontend/package.json`:

```json
"test:errors": "node --experimental-strip-types --test lib/error-utils.test.ts"
```

- [ ] **Step 3: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run test:errors
```

Expected: FAIL if current fallback text/raw handling does not match.

- [ ] **Step 4: Update `error-utils.ts`**

Requirements:
- Parse backend `code`, `title`, `message`, `details`, and `requestId`.
- Never show raw all-caps codes directly.
- Prefer backend `message` when it is readable.
- Use local copy for generic/network/session errors.

Add or adapt this shape:

```typescript
export interface BackendErrorResponse {
  success?: false;
  code?: string;
  title?: string;
  message?: string | string[];
  statusCode?: number;
  requestId?: string;
  details?: Record<string, unknown>;
}

const FRIENDLY_BY_CODE: Record<string, string> = {
  UNAUTHORIZED: 'Please sign in again to continue.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  VALIDATION_FAILED: 'Some fields need attention before you can continue.',
  INTERNAL_SERVER_ERROR: 'Something went wrong on our side. Please try again or contact support.',
  INVALID_PASSWORD: 'The username or password is incorrect.',
  ADMIN_NOT_FOUND: 'We could not find that admin account.',
  FRANCHISEE_NOT_FOUND: 'We could not find that franchisee.',
  STUDENT_NOT_FOUND: 'We could not find that student.',
  ORDER_NOT_FOUND: 'We could not find that order.',
};
```

Keep existing exported function names so current call sites continue compiling.

- [ ] **Step 5: Update Axios request/response ID handling**

In `lib/axios.ts` request interceptor:
- Generate `X-Request-Id` when absent.
- Keep multipart content-type logic unchanged.

Add helper:

```typescript
function createRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `web_${crypto.randomUUID()}`;
  }
  return `web_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}
```

Set header:

```typescript
config.headers.set?.('X-Request-Id', createRequestId());
```

If headers is a plain object, set `(config.headers as Record<string, string>)['X-Request-Id']`.

- [ ] **Step 6: Update React Query global error handling**

In `components/providers/query-provider.tsx`, replace direct `error?.response?.data?.message` logic with:

```typescript
import { getUserFriendlyMessage } from '@/lib/error-utils';
```

Then:

```typescript
toast.error(getUserFriendlyMessage(error, 'An error occurred while fetching data'));
```

and:

```typescript
toast.error(getUserFriendlyMessage(error, 'An error occurred while performing the action'));
```

- [ ] **Step 7: Run frontend verification**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run test:errors
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 8: Commit**

```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
git add package.json lib/error-utils.ts lib/error-utils.test.ts lib/axios.ts components/providers/query-provider.tsx
git commit -m "feat(errors): map API errors to friendly frontend content"
```

---

## Task 6: Backend Notification Type and Content Catalog

**Files:**
- Create: `src/modules/communications/domain/notification-types.ts`
- Create: `src/modules/communications/domain/notification-content.ts`
- Modify: `src/modules/communications/application/dto/send-notification.dto.ts`
- Modify: `src/modules/communications/application/services/notification.service.ts`
- Modify: `src/modules/communications/application/listeners/notification.listener.ts`
- Test: `test/unit/notification-content.spec.ts`

- [ ] **Step 1: Run GitNexus impact**

```bash
gitnexus_impact({ repo: "IPA-back", target: "NotificationService", file_path: "src/modules/communications/application/services/notification.service.ts", direction: "upstream", maxDepth: 2 })
gitnexus_impact({ repo: "IPA-back", target: "NotificationEventListener", file_path: "src/modules/communications/application/listeners/notification.listener.ts", direction: "upstream", maxDepth: 2 })
```

- [ ] **Step 2: Write notification content test**

```typescript
// test/unit/notification-content.spec.ts
import {
  buildNotificationContent,
} from '../../src/modules/communications/domain/notification-content';
import { NotificationType } from '../../src/modules/communications/domain/notification-types';

describe('notification content catalog', () => {
  it('builds friendly order shipped content', () => {
    const content = buildNotificationContent(NotificationType.ORDER_SHIPPED, {
      orderId: 10,
      dcPdfPath: '/uploads/dc.pdf',
    });

    expect(content).toEqual({
      title: 'Order shipped',
      body: 'Order #10 has been shipped.',
      action: {
        label: 'View order',
        href: '/admin/operations?tab=orders',
      },
    });
  });

  it('falls back safely for unknown metadata values', () => {
    const content = buildNotificationContent(NotificationType.LOW_STOCK, {});
    expect(content.title).toBe('Low stock detected');
    expect(content.body).toBe('An inventory item is below its reorder point.');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/notification-content.spec.ts --no-coverage
```

Expected: FAIL because notification catalog does not exist.

- [ ] **Step 4: Create `notification-types.ts`**

```typescript
// src/modules/communications/domain/notification-types.ts
export enum NotificationType {
  FRANCHISE_APPROVED = 'FRANCHISE_APPROVED',
  AGREEMENT_PENDING_SIGNATURE = 'AGREEMENT_PENDING_SIGNATURE',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  RECEIVABLE_ITEM_PAID = 'RECEIVABLE_ITEM_PAID',
  RECEIVABLE_REMINDER = 'RECEIVABLE_REMINDER',
  AGREEMENT_HOLD_APPLIED = 'AGREEMENT_HOLD_APPLIED',
  AGREEMENT_HOLD_CLEARED = 'AGREEMENT_HOLD_CLEARED',
  ORDER_PLACED = 'ORDER_PLACED',
  ORDER_CREATED = 'ORDER_CREATED',
  ORDER_SHIPPED = 'ORDER_SHIPPED',
  ORDER_CANCELLED = 'ORDER_CANCELLED',
  ORDER_BACKORDERED = 'ORDER_BACKORDERED',
  LOW_STOCK = 'LOW_STOCK',
  REPLENISHMENT_DRAFT_CREATED = 'REPLENISHMENT_DRAFT_CREATED',
  CI_CREDENTIALS_ISSUED = 'CI_CREDENTIALS_ISSUED',
  CI_AGREEMENT_ISSUED = 'CI_AGREEMENT_ISSUED',
  SHIPMENT_CREATED = 'SHIPMENT_CREATED',
}
```

- [ ] **Step 5: Create `notification-content.ts`**

```typescript
// src/modules/communications/domain/notification-content.ts
import { NotificationType } from './notification-types';

export interface NotificationAction {
  label: string;
  href: string;
}

export interface NotificationContent {
  title: string;
  body: string;
  action?: NotificationAction;
}

type NotificationMetadata = Record<string, unknown>;

function readNumber(metadata: NotificationMetadata, key: string): number | null {
  const value = metadata[key];
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function readString(metadata: NotificationMetadata, key: string): string | null {
  const value = metadata[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function buildNotificationContent(
  type: NotificationType,
  metadata: NotificationMetadata = {},
): NotificationContent {
  switch (type) {
    case NotificationType.ORDER_SHIPPED: {
      const orderId = readNumber(metadata, 'orderId');
      return {
        title: 'Order shipped',
        body: orderId ? `Order #${orderId} has been shipped.` : 'An order has been shipped.',
        action: { label: 'View order', href: '/admin/operations?tab=orders' },
      };
    }
    case NotificationType.ORDER_BACKORDERED: {
      const orderId = readNumber(metadata, 'orderId');
      return {
        title: 'Order backordered',
        body: orderId
          ? `Order #${orderId} is waiting for stock before shipment.`
          : 'An order is waiting for stock before shipment.',
        action: { label: 'View order', href: '/admin/operations?tab=orders' },
      };
    }
    case NotificationType.LOW_STOCK: {
      const itemName = readString(metadata, 'itemName');
      const locationCode = readString(metadata, 'locationCode');
      const availableQty = readNumber(metadata, 'availableQty');
      const reorderPoint = readNumber(metadata, 'reorderPoint');
      const hasFullData = itemName && locationCode && availableQty !== null && reorderPoint !== null;
      return {
        title: 'Low stock detected',
        body: hasFullData
          ? `${itemName} at ${locationCode} has ${availableQty} available against reorder point ${reorderPoint}.`
          : 'An inventory item is below its reorder point.',
        action: { label: 'View inventory', href: '/admin/inventory' },
      };
    }
    case NotificationType.AGREEMENT_PENDING_SIGNATURE:
      return {
        title: 'Agreement ready for signature',
        body: 'Please review and sign your agreement. Payment will be available after signing.',
        action: { label: 'Open agreement', href: '/franchisee/agreement' },
      };
    case NotificationType.PAYMENT_RECEIVED:
      return {
        title: 'Payment received',
        body: 'Your payment was recorded successfully.',
        action: { label: 'View payments', href: '/franchisee/franchise' },
      };
    case NotificationType.FRANCHISE_APPROVED:
      return {
        title: 'Franchise approved',
        body: 'A franchise application was approved.',
        action: { label: 'View franchises', href: '/admin/franchise?tab=applications' },
      };
    default:
      return {
        title: 'Notification',
        body: 'There is a new update in your account.',
      };
  }
}
```

After tests pass, add explicit cases for every `NotificationType` listed in `notification-types.ts`. Keep bodies short and user-friendly.

- [ ] **Step 6: Type `SendNotificationDto`**

Change:

```typescript
type: string;
```

to:

```typescript
import { NotificationType } from '../../domain/notification-types';

type: NotificationType;
```

Keep `title` and `body` optional only if `NotificationService.send()` can build them from catalog. Preferred final shape:

```typescript
export interface SendNotificationDto {
  recipientId: number;
  recipientType: NotificationRecipientType;
  type: NotificationType;
  title?: string;
  body?: string;
  metadata?: Record<string, unknown>;
}
```

- [ ] **Step 7: Update `NotificationService.send()`**

Before persistence:

```typescript
const metadata = dto.metadata ?? {};
const content = buildNotificationContent(dto.type, metadata);
const title = dto.title ?? content.title;
const body = dto.body ?? content.body;
const metadataWithAction = content.action
  ? { ...metadata, action: content.action }
  : metadata;
```

Persist and emit `title`, `body`, and `metadataWithAction`.

- [ ] **Step 8: Update `notification.listener.ts`**

Replace string literals like:

```typescript
type: 'ORDER_SHIPPED',
title: 'Order shipped',
body: `Order #${event.orderId} — DC: ${event.dcPdfPath}`,
metadata: { dcPdfPath: event.dcPdfPath },
```

with:

```typescript
type: NotificationType.ORDER_SHIPPED,
metadata: {
  orderId: event.orderId,
  dcPdfPath: event.dcPdfPath,
},
```

Import `NotificationType` once at the top.

- [ ] **Step 9: Add warning logs for notification dispatch failures**

When a listener intentionally catches notification failures, log a structured warning with:

```typescript
{
  event: DomainEvent.CI_AGREEMENT_ISSUED,
  notificationType: NotificationType.CI_AGREEMENT_ISSUED,
  recipientType: NotificationRecipientType.admin,
  recipientId: 1,
}
```

Do not swallow silently.

- [ ] **Step 10: Run tests and build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/notification-content.spec.ts --no-coverage
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 11: Commit**

```bash
git add src/modules/communications/domain/notification-types.ts src/modules/communications/domain/notification-content.ts src/modules/communications/application/dto/send-notification.dto.ts src/modules/communications/application/services/notification.service.ts src/modules/communications/application/listeners/notification.listener.ts test/unit/notification-content.spec.ts
git commit -m "feat(notifications): centralize notification types and friendly content"
```

---

## Task 7: Frontend Notification Mapping and Display

**Files:**
- Modify: `../IPA-frontend/lib/notification.types.ts`
- Modify: `../IPA-frontend/services/notification.service.ts`
- Modify: `../IPA-frontend/context/notification-context.tsx`
- Modify: `../IPA-frontend/components/shared/notification-bell.tsx`
- Test: `../IPA-frontend/lib/notification-content.test.ts`

- [ ] **Step 1: Write notification mapping test**

Create `C:\Users\Administrator\Desktop\IPA\IPA-frontend\lib\notification-content.test.ts`:

```typescript
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mapApiNotificationRow } from '../services/notification.service.ts';

describe('mapApiNotificationRow', () => {
  it('uses backend title and body instead of raw enum text', () => {
    const mapped = mapApiNotificationRow({
      id: 1,
      recipientId: 2,
      recipientType: 'franchisee',
      type: 'ORDER_SHIPPED',
      title: 'Order shipped',
      body: 'Order #10 has been shipped.',
      metadata: { action: { label: 'View order', href: '/franchisee/orders' } },
      isRead: false,
      createdAt: '2026-05-15T10:00:00.000Z',
    });

    assert.equal(mapped.title, 'Order shipped');
    assert.equal(mapped.message, 'Order #10 has been shipped.');
    assert.deepEqual(mapped.action, { label: 'View order', href: '/franchisee/orders' });
  });
});
```

- [ ] **Step 2: Add test script**

In `IPA-frontend/package.json`, add:

```json
"test:notifications": "node --experimental-strip-types --test lib/notification-content.test.ts"
```

- [ ] **Step 3: Run test to verify it fails**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run test:notifications
```

Expected: FAIL because current `Notification` type does not include `title/body/action`.

- [ ] **Step 4: Update `notification.types.ts`**

Use uppercase backend notification values. Keep legacy lowercase values only as accepted string compatibility, not as the primary enum.

```typescript
export enum NotificationType {
  FRANCHISE_APPROVED = 'FRANCHISE_APPROVED',
  AGREEMENT_PENDING_SIGNATURE = 'AGREEMENT_PENDING_SIGNATURE',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  RECEIVABLE_ITEM_PAID = 'RECEIVABLE_ITEM_PAID',
  RECEIVABLE_REMINDER = 'RECEIVABLE_REMINDER',
  AGREEMENT_HOLD_APPLIED = 'AGREEMENT_HOLD_APPLIED',
  AGREEMENT_HOLD_CLEARED = 'AGREEMENT_HOLD_CLEARED',
  ORDER_PLACED = 'ORDER_PLACED',
  ORDER_CREATED = 'ORDER_CREATED',
  ORDER_SHIPPED = 'ORDER_SHIPPED',
  ORDER_CANCELLED = 'ORDER_CANCELLED',
  ORDER_BACKORDERED = 'ORDER_BACKORDERED',
  LOW_STOCK = 'LOW_STOCK',
  REPLENISHMENT_DRAFT_CREATED = 'REPLENISHMENT_DRAFT_CREATED',
  CI_CREDENTIALS_ISSUED = 'CI_CREDENTIALS_ISSUED',
  CI_AGREEMENT_ISSUED = 'CI_AGREEMENT_ISSUED',
  SHIPMENT_CREATED = 'SHIPMENT_CREATED',
}

export interface NotificationAction {
  label: string;
  href: string;
}

export interface Notification {
  id: number;
  recipientId: number;
  type: NotificationType | string;
  title: string;
  message: string;
  action?: NotificationAction;
  isRead: boolean;
  userType: UserType;
  createdAt: Date;
  updatedAt: Date;
}
```

- [ ] **Step 5: Update `mapApiNotificationRow()`**

Requirements:
- Use `row.title` as `title`.
- Use `row.body` or `row.message` as `message`.
- Read `metadata.action.href` and `metadata.action.label` if present.
- Keep fallback for old rows where only `message` exists.
- Do not show `ORDER_SHIPPED` or any enum string as the visible message.

- [ ] **Step 6: Update `NotificationBell` display**

Change notification row JSX from a single message line to:

```tsx
<p className="text-sm font-medium leading-tight">
  {notification.title}
</p>
<p className="text-xs text-muted-foreground leading-snug">
  {notification.message}
</p>
```

Update route resolution:
- First use `notification.action?.href`.
- Then fallback to existing `switch` mapping.

- [ ] **Step 7: Update realtime toast**

In `notification-context.tsx`, change:

```typescript
toast.info(notification.message, { duration: 5000 });
```

to:

```typescript
toast.info(notification.title, {
  description: notification.message,
  duration: 5000,
});
```

- [ ] **Step 8: Run frontend tests and build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run test:notifications
npm run build
```

Expected: PASS and build succeeds.

- [ ] **Step 9: Commit**

```bash
git add package.json lib/notification.types.ts lib/notification-content.test.ts services/notification.service.ts context/notification-context.tsx components/shared/notification-bell.tsx
git commit -m "feat(notifications): show friendly notification title body and actions"
```

---

## Task 8: Frontend Client Telemetry Endpoint and Provider

**Files:**
- Create: `../IPA-frontend/lib/client-telemetry.ts`
- Create: `../IPA-frontend/app/api/client-log/route.ts`
- Create: `../IPA-frontend/components/providers/client-telemetry-provider.tsx`
- Modify: `../IPA-frontend/app/layout.tsx`
- Modify: `../IPA-frontend/lib/axios.ts`
- Modify: `../IPA-frontend/.env.local.example`

- [ ] **Step 1: Create telemetry helper**

```typescript
// lib/client-telemetry.ts
export type ClientLogKind = 'api_failure' | 'runtime_error' | 'unhandled_rejection';
export type ClientLogLevel = 'warn' | 'error';

export interface ClientLogPayload {
  kind: ClientLogKind;
  level: ClientLogLevel;
  message: string;
  route?: string;
  requestId?: string;
  api?: {
    method?: string;
    url?: string;
    statusCode?: number;
  };
  metadata?: Record<string, string | number | boolean | null>;
}

const MAX_MESSAGE_LENGTH = 1000;

function trimMessage(message: unknown): string {
  const text = typeof message === 'string' ? message : String(message ?? 'Unknown client error');
  return text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}...` : text;
}

export function sanitizeClientLog(input: ClientLogPayload): ClientLogPayload {
  return {
    kind: input.kind,
    level: input.level,
    message: trimMessage(input.message),
    route: input.route,
    requestId: input.requestId,
    api: input.api
      ? {
          method: input.api.method,
          url: input.api.url?.split('?')[0],
          statusCode: input.api.statusCode,
        }
      : undefined,
    metadata: input.metadata,
  };
}

export function sendClientLog(payload: ClientLogPayload): void {
  if (typeof window === 'undefined') return;
  const body = JSON.stringify(sanitizeClientLog(payload));
  const blob = new Blob([body], { type: 'application/json' });
  if (navigator.sendBeacon) {
    navigator.sendBeacon('/api/client-log', blob);
    return;
  }
  void fetch('/api/client-log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}
```

- [ ] **Step 2: Create Next.js API route**

```typescript
// app/api/client-log/route.ts
import { NextRequest, NextResponse } from 'next/server';

const MAX_BODY_BYTES = 10_000;

export async function POST(req: NextRequest) {
  const contentLength = Number(req.headers.get('content-length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  console.error(
    JSON.stringify({
      app: 'ipa-frontend',
      env: process.env.NODE_ENV ?? 'development',
      event: 'client_log',
      payload,
      timestamp: new Date().toISOString(),
    }),
  );

  return NextResponse.json({ ok: true });
}
```

- [ ] **Step 3: Create telemetry provider**

```tsx
// components/providers/client-telemetry-provider.tsx
'use client';

import { useEffect } from 'react';
import { sendClientLog } from '@/lib/client-telemetry';

export function ClientTelemetryProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      sendClientLog({
        kind: 'runtime_error',
        level: 'error',
        message: event.message,
        route: window.location.pathname,
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      sendClientLog({
        kind: 'unhandled_rejection',
        level: 'error',
        message: event.reason instanceof Error ? event.reason.message : String(event.reason),
        route: window.location.pathname,
      });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return <>{children}</>;
}
```

- [ ] **Step 4: Register provider in `app/layout.tsx`**

Wrap the existing app provider tree with:

```tsx
<ClientTelemetryProvider>
  {/* existing providers and children */}
</ClientTelemetryProvider>
```

- [ ] **Step 5: Send failed API telemetry from Axios**

In `lib/axios.ts`, import:

```typescript
import { sendClientLog } from '@/lib/client-telemetry';
```

In the response error interceptor before `return Promise.reject(error);`, add:

```typescript
if (typeof window !== 'undefined' && error?.config?.url) {
  sendClientLog({
    kind: 'api_failure',
    level: error.response?.status >= 500 ? 'error' : 'warn',
    message: error.response?.data?.message ?? error.message ?? 'API request failed',
    route: window.location.pathname,
    requestId:
      error.response?.data?.requestId ??
      error.response?.headers?.['x-request-id'] ??
      error.config?.headers?.['X-Request-Id'],
    api: {
      method: error.config?.method?.toUpperCase(),
      url: error.config?.url,
      statusCode: error.response?.status,
    },
  });
}
```

Skip telemetry for refresh/logout calls by reusing `isAuthFlowRequest()`.

- [ ] **Step 6: Update `.env.local.example`**

Append:

```bash
# Client-side telemetry is posted to /api/client-log and collected from Next.js server logs.
NEXT_PUBLIC_CLIENT_TELEMETRY_ENABLED=true
```

- [ ] **Step 7: Run frontend build**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run build
```

Expected: Build succeeds.

- [ ] **Step 8: Commit**

```bash
git add lib/client-telemetry.ts app/api/client-log/route.ts components/providers/client-telemetry-provider.tsx app/layout.tsx lib/axios.ts .env.local.example
git commit -m "feat(observability): add safe frontend client telemetry"
```

---

## Task 9: VM Observability Stack with Loki, Promtail, and Grafana

**Files:**
- Create: `ops/observability/docker-compose.yml`
- Create: `ops/observability/loki-config.yml`
- Create: `ops/observability/promtail-config.yml`
- Create: `ops/observability/grafana/provisioning/datasources/loki.yml`
- Create: `ops/observability/grafana/provisioning/dashboards/dashboards.yml`
- Create: `ops/observability/grafana/dashboards/ipa-api-overview.json`
- Create: `ops/observability/grafana/dashboards/ipa-frontend-overview.json`
- Create: `ops/observability/README.md`

- [ ] **Step 1: Create Docker Compose stack**

```yaml
# ops/observability/docker-compose.yml
services:
  loki:
    image: grafana/loki:3.2.1
    command: -config.file=/etc/loki/loki-config.yml
    ports:
      - "3100:3100"
    volumes:
      - ./loki-config.yml:/etc/loki/loki-config.yml:ro
      - loki-data:/loki
    restart: unless-stopped

  promtail:
    image: grafana/promtail:3.2.1
    command: -config.file=/etc/promtail/promtail-config.yml
    volumes:
      - ./promtail-config.yml:/etc/promtail/promtail-config.yml:ro
      - /var/log:/var/log:ro
      - /var/lib/docker/containers:/var/lib/docker/containers:ro
      - /run/log/journal:/run/log/journal:ro
    restart: unless-stopped
    depends_on:
      - loki

  grafana:
    image: grafana/grafana:11.3.0
    ports:
      - "3001:3000"
    environment:
      GF_SECURITY_ADMIN_USER: ${GRAFANA_ADMIN_USER:-admin}
      GF_SECURITY_ADMIN_PASSWORD: ${GRAFANA_ADMIN_PASSWORD:-change-me}
    volumes:
      - grafana-data:/var/lib/grafana
      - ./grafana/provisioning:/etc/grafana/provisioning:ro
      - ./grafana/dashboards:/var/lib/grafana/dashboards:ro
    restart: unless-stopped
    depends_on:
      - loki

volumes:
  loki-data:
  grafana-data:
```

- [ ] **Step 2: Create Loki config**

```yaml
# ops/observability/loki-config.yml
auth_enabled: false

server:
  http_listen_port: 3100

common:
  path_prefix: /loki
  storage:
    filesystem:
      chunks_directory: /loki/chunks
      rules_directory: /loki/rules
  replication_factor: 1
  ring:
    kvstore:
      store: inmemory

schema_config:
  configs:
    - from: 2024-01-01
      store: tsdb
      object_store: filesystem
      schema: v13
      index:
        prefix: index_
        period: 24h

limits_config:
  retention_period: 30d
```

- [ ] **Step 3: Create Promtail config**

```yaml
# ops/observability/promtail-config.yml
server:
  http_listen_port: 9080
  grpc_listen_port: 0

positions:
  filename: /tmp/positions.yaml

clients:
  - url: http://loki:3100/loki/api/v1/push

scrape_configs:
  - job_name: ipa_backend_pm2
    static_configs:
      - targets: [localhost]
        labels:
          app: ipa-backend
          env: production
          __path__: /var/log/ipa/backend*.log
    pipeline_stages:
      - json:
          expressions:
            level: level
            requestId: requestId
            method: method
            route: route
            path: path
            statusCode: statusCode
            code: code
            durationMs: durationMs
      - labels:
          level:
          method:
          route:
          statusCode:
          code:

  - job_name: ipa_frontend_pm2
    static_configs:
      - targets: [localhost]
        labels:
          app: ipa-frontend
          env: production
          __path__: /var/log/ipa/frontend*.log
    pipeline_stages:
      - json:
          expressions:
            event: event
            level: level
            route: route
            kind: payload.kind
      - labels:
          event:
          kind:
```

- [ ] **Step 4: Create Grafana datasource provisioning**

```yaml
# ops/observability/grafana/provisioning/datasources/loki.yml
apiVersion: 1

datasources:
  - name: Loki
    type: loki
    access: proxy
    url: http://loki:3100
    isDefault: true
```

- [ ] **Step 5: Create dashboard provisioning**

```yaml
# ops/observability/grafana/provisioning/dashboards/dashboards.yml
apiVersion: 1

providers:
  - name: IPA
    orgId: 1
    folder: IPA Production
    type: file
    disableDeletion: false
    editable: true
    options:
      path: /var/lib/grafana/dashboards
```

- [ ] **Step 6: Create minimal dashboard JSON files**

Create `ipa-api-overview.json` with panels for:
- 5xx count by route
- 4xx count by route
- top failing error codes
- p95 API duration by route
- recent backend error logs table filtered by `{app="ipa-backend"}`

Create `ipa-frontend-overview.json` with panels for:
- frontend `api_failure` count
- runtime error count
- top failing browser routes
- recent client logs table filtered by `{app="ipa-frontend", event="client_log"}`

Use Grafana Loki queries such as:

```logql
sum by (route) (count_over_time({app="ipa-backend", statusCode=~"5.."}[5m]))
sum by (code) (count_over_time({app="ipa-backend", code!=""}[15m]))
quantile_over_time(0.95, {app="ipa-backend"} | json | unwrap durationMs [5m]) by (route)
count_over_time({app="ipa-frontend", event="client_log"} | json | payload_kind="api_failure" [5m])
```

- [ ] **Step 7: Create README**

`ops/observability/README.md` must include:
- VM prerequisites: Docker, Docker Compose, open port `3001` only to trusted IPs.
- How to start stack:

```bash
cd /path/to/ipa-new/ops/observability
GRAFANA_ADMIN_PASSWORD='strong-password' docker compose up -d
```

- How backend/frontend logs should be written:

```bash
mkdir -p /var/log/ipa
pm2 start dist/main.js --name ipa-backend --log /var/log/ipa/backend.log
pm2 start npm --name ipa-frontend -- start -- --hostname 127.0.0.1 --port 3000 --log /var/log/ipa/frontend.log
```

- How to search by request ID in Grafana:

```logql
{app="ipa-backend"} |= "req_..."
```

- How to find a failing API:

```logql
sum by (route, statusCode, code) (count_over_time({app="ipa-backend", statusCode=~"4..|5.."}[15m]))
```

- Production safety notes: keep Grafana behind firewall or reverse proxy auth; do not expose Loki publicly.

- [ ] **Step 8: Commit**

```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
git add ops/observability
git commit -m "docs(observability): add Loki Grafana Promtail VM stack"
```

---

## Task 10: Replace Remaining Raw Error Toasts Incrementally

**Files:**
- Modify: selected frontend files from `rg "toast\.error|error\?\.response|response\.data\.message" ../IPA-frontend`

- [ ] **Step 1: Find raw error rendering**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
rg "toast\.error|error\?\.response|response\.data\.message|getErrorMessage|getUserFriendlyMessage" app components services hooks lib -g "*.ts" -g "*.tsx"
```

- [ ] **Step 2: Update high-risk pages first**

Prioritize:
- login/admin-login
- payments
- orders
- agreement signing/payment
- notification actions
- admin create/update flows

Use:

```typescript
toast.error(getUserFriendlyMessage(error, 'Unable to complete the action.'));
```

For toasts supporting descriptions:

```typescript
toast.error('Unable to complete the action', {
  description: getUserFriendlyMessage(error),
});
```

- [ ] **Step 3: Keep intentional client validation messages**

Do not replace messages like:
- `Signature image must be 5 MB or smaller.`
- `Please accept the terms to continue.`
- `Select at least one program.`

Those are already user-friendly local validation messages.

- [ ] **Step 4: Build and commit in small batches**

Run after each batch:

```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run build
```

Commit:

```bash
git add <updated-files>
git commit -m "fix(frontend): use friendly API error messages in critical flows"
```

---

## Task 11: Production Manual Verification

- [ ] **Step 1: Backend unit verification**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\ipa-new
npx jest test/unit/log-redaction.spec.ts test/unit/request-context.middleware.spec.ts test/unit/error-catalog.spec.ts test/unit/error-exception.spec.ts test/unit/http-exception-filter.spec.ts test/unit/notification-content.spec.ts --no-coverage
npm run build
```

Expected: all selected tests pass and backend builds.

- [ ] **Step 2: Frontend verification**

Run:
```bash
cd C:\Users\Administrator\Desktop\IPA\IPA-frontend
npm run test:errors
npm run test:notifications
npm run build
```

Expected: tests pass and frontend builds.

- [ ] **Step 3: Local API behavior checks**

Start backend and frontend. Then verify:
- A 400 validation error returns `success=false`, `code=VALIDATION_FAILED`, `title`, `message`, `requestId`.
- A 401 returns `code=UNAUTHORIZED` and frontend shows sign-in friendly copy.
- A forced 500 returns `code=INTERNAL_SERVER_ERROR` without stack in JSON.
- Every response includes `X-Request-Id`.
- Backend log line for the same request contains the same request ID.

- [ ] **Step 4: Notification behavior checks**

Trigger one notification event, preferably order shipped or low stock. Verify:
- Database row has stable uppercase `type`.
- Row has user-friendly `title` and `body`.
- SSE payload includes `title`, `body`, and metadata action if defined.
- Notification bell displays title/body, not enum constants.
- Clicking notification follows `metadata.action.href` or fallback route.

- [ ] **Step 5: Frontend telemetry checks**

Temporarily trigger:
- one failed API call
- one runtime error in a dev-only test button or console snippet
- one unhandled promise rejection

Verify Next.js server logs contain JSON with:

```json
{
  "app": "ipa-frontend",
  "event": "client_log"
}
```

Verify payload does not contain cookies, tokens, passwords, or request bodies.

- [ ] **Step 6: VM observability checks**

On the VM:

```bash
cd /path/to/ipa-new/ops/observability
docker compose up -d
docker compose ps
```

Open Grafana on port `3001` through a trusted network path. Verify:
- Loki datasource is healthy.
- `{app="ipa-backend"}` returns backend logs.
- `{app="ipa-frontend"}` returns frontend logs.
- Searching a known request ID returns both API failure and related frontend telemetry if applicable.

- [ ] **Step 7: Final GitNexus change detection**

Run in each repo before final handoff:

```bash
gitnexus_detect_changes({ repo: "IPA-back", scope: "all" })
gitnexus_detect_changes({ repo: "Abacus", scope: "all" })
```

Expected: affected flows match logging/errors/notifications/telemetry only. Investigate any unrelated flows before handoff.

---

## Self-Review Checklist

**Spec coverage:**

| Requirement | Task |
|---|---|
| Monitor which specific API is failing | Tasks 1, 2, 4, 9, 11 |
| Production-grade backend logging | Tasks 1, 2, 4 |
| Search by request ID/status/route/error code | Tasks 2, 4, 9 |
| Frontend browser/API failure visibility | Tasks 5, 8, 9 |
| User-friendly backend error content | Tasks 3, 4, 5, 10 |
| Error enums mapped to frontend | Tasks 3, 5, 10 |
| Notification enum/content solidified | Tasks 6, 7 |
| Notification UI does not show raw constants | Task 7 |
| VM monitoring stack | Task 9 |
| Verification and rollout checks | Task 11 |

**No-log safety rules:**

- Do not log `Authorization`, `Cookie`, `Set-Cookie`, passwords, JWTs, refresh tokens, access tokens, request bodies containing credentials, uploaded file bodies, or full payment gateway secrets.
- Log payment IDs/order IDs/statuses, but not card/bank/payment secret material.
- Internal stack traces are allowed in backend logs, never in API responses.
- Frontend telemetry must strip query strings from URLs and never include request bodies.

**Acceptance criteria:**

- Backend and frontend builds pass.
- Friendly error envelope exists for domain, validation, auth, and internal failures.
- Every API response includes `X-Request-Id`.
- Grafana can answer: "Which API failed most in the last 15 minutes?", "Which error code is spiking?", "What happened for request ID X?", and "Are frontend users seeing API failures?"
- Notification content comes from a catalog or safe backend content, not ad hoc raw enum display.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-15-production-observability-error-notification-content.md`.

**Two execution options:**

**1. Subagent-Driven (recommended)** - Dispatch focused workers for backend logging/errors, notifications, frontend error/telemetry, and ops docs, with review between tasks.

**2. Inline Execution** - Execute tasks in this session using `superpowers:executing-plans`, with checkpoints after backend contract work, frontend mapping work, and ops docs.
