import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ValidationPipe, BadRequestException } from '@nestjs/common';
import { HttpExceptionFilter } from './infrastructure/filters/http-exception.filter';
import { ResponseInterceptor } from './infrastructure/interceptors/response.interceptor';
import { RequestContextMiddleware } from './infrastructure/logging/request-context.middleware';
import { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';
import * as fs from 'fs';
import { resolveProjectRoot } from './infrastructure/paths/project-root';
import { createUploadsAuthMiddleware } from './infrastructure/auth/uploads-auth.middleware';
import { UploadsOwnershipResolver } from './infrastructure/auth/uploads-ownership.resolver';
import { SESSION_STORE, SessionStore } from './infrastructure/auth/session-store';
import {
  firebaseServiceAccountPath,
  initFirebasePush,
} from './infrastructure/push/firebase-push';

async function bootstrap() {
  // rawBody:true + Nest-registered parsers: the Razorpay webhook needs the
  // exact request bytes for signature validation (`req.rawBody`), and Nest's
  // rawBody verify-hook only works through its own parser registration —
  // NOT through manually `app.use`d body-parser middleware.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '1mb' });
  // Behind nginx: trust the first proxy hop so req.ip / secure cookies see the client.
  app.set('trust proxy', 1);
  // CORP "same-site" (not the "same-origin" default) so /uploads assets still
  // load if the API is ever exposed on a sibling subdomain of the SPA.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  const requestContext = new RequestContextMiddleware();
  app.use(requestContext.use.bind(requestContext));
  app.use((req, res, next) => {
    res.header('Vary', 'Origin');
    next();
  });

  const configuredOrigins = (process.env.CORS_ALLOWED_ORIGINS ||
    'http://localhost:3000,http://localhost:3001')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const localDevOrigins = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001',
  ];
  const allowedOrigins = [...new Set([...configuredOrigins, ...localDevOrigins])];

  const isAllowedOrigin = (origin?: string) => {
    if (!origin) return true;
    if (allowedOrigins.includes(origin)) return true;
    try {
      const { protocol, hostname } = new URL(origin);
      if (protocol !== 'https:') return false;
      const host = hostname.toLowerCase();
      // Vercel production + git preview deployments of ipafrontend
      return (
        host === 'ipa-frountend.vercel.app' ||
        (host.endsWith('.vercel.app') && host.startsWith('ipa-frountend'))
      );
    } catch {
      return false;
    }
  };

  app.enableCors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Cookie',
      'X-Requested-With',
      'X-Request-Id',
    ],
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  });

  const rootDir = resolveProjectRoot();
  const uploadsPath = path.join(rootDir, 'uploads');
  fs.mkdirSync(uploadsPath, { recursive: true });
  // I1: serve-static runs outside Nest's guard pipeline, so /uploads was
  // world-readable. This MUST stay above useStaticAssets — Express dispatches
  // in registration order, and behind it the gate never runs. cookieParser is
  // already registered above, which this depends on.
  app.use(
    '/uploads',
    createUploadsAuthMiddleware({
      jwt: app.get(JwtService),
      config: app.get(ConfigService),
      sessions: app.get<SessionStore>(SESSION_STORE),
      ownership: new UploadsOwnershipResolver(),
    }),
  );
  app.useStaticAssets(uploadsPath, {
    prefix: '/uploads/',
    index: false,
    fallthrough: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'attachment');
    },
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      // Reject unknown properties instead of silently stripping them. Safe to
      // turn on only now that every @Body() has a real DTO class — until this
      // pass, eleven handlers took inline object types, which class-validator
      // sees as having NO declared properties, so this would have rejected
      // every field they were sent.
      //
      // NOTE: this is the one behaviour change in this pass that a client can
      // notice — a request carrying an extra field now gets 400 where it used
      // to get a 200 with the field dropped. Smoke-test the signing and
      // payment flows on staging before shipping.
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const messages = errors?.flatMap((err) =>
          err?.constraints ? Object.values(err.constraints) : [],
        );
        return new BadRequestException(messages.filter(Boolean));
      },
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  // `pm2 reload` sends SIGTERM. Without this Nest never runs its shutdown
  // hooks, so in-flight requests are dropped and a @nestjs/schedule cron or an
  // outbox relay pass can be killed mid-transaction on every deploy.
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 5500;
  await app.listen(port, '0.0.0.0');
  console.log(`IPA-new listening on 0.0.0.0:${port}`);
  if (initFirebasePush()) {
    console.log('Push notifications ready');
  } else {
    console.warn(
      `Push notifications off. Add a Firebase service account at ${firebaseServiceAccountPath()}`,
    );
  }
}
void bootstrap();
