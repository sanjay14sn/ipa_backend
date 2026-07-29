import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import {
  SESSION_COOKIE,
  SessionRealm,
  sessionPrincipal,
  signSession,
} from '@infra/auth/session';
import { SESSION_STORE, SessionStore } from '@infra/auth/session-store';

/**
 * Signs a session token AND seeds the session store — a valid signature alone
 * is rejected by the guards (no server-side record = dead session). The e2e
 * env runs with REDIS_URL='' so the store is the InMemorySessionStore, whose
 * mutations are synchronous — the fire-and-forget create below cannot race
 * the request.
 */
function establishTestSession(
  app: INestApplication,
  realm: SessionRealm,
  payload: Record<string, unknown> & { sub: number },
): string {
  const jwt = app.get(JwtService);
  const config = app.get(ConfigService);
  const store = app.get<SessionStore>(SESSION_STORE);
  const secret = config.get<string>('session.secret') as string;
  const sid = randomUUID();
  const token = signSession(jwt, secret, realm, payload, 1, sid);
  void store.create(sid, sessionPrincipal(realm, payload.sub), 3600);
  return `${SESSION_COOKIE[realm]}=${token}`;
}

export function ciCookie(
  app: INestApplication,
  franchiseeId: number,
  instructorId: number,
  franchiseId: string,
  programId: number,
): string {
  return establishTestSession(app, 'ci', {
    sub: franchiseeId,
    instructorId,
    franchiseId,
    programId,
    role: 'course-instructor',
  });
}

export function adminCookie(app: INestApplication, adminId: number): string {
  return establishTestSession(app, 'admin', { sub: adminId, role: 'admin' });
}

export function franchiseeCookie(
  app: INestApplication,
  franchiseeId: number,
  franchiseId: string,
): string {
  return establishTestSession(app, 'franchisee', {
    sub: franchiseeId,
    franchiseId,
    role: 'franchisee',
  });
}
