import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { signSession, verifySession } from '@infra/auth/session';
import { InMemorySessionStore } from '@infra/auth/session-store';
import { AdminJwtGuard } from '@infra/auth/admin-jwt.guard';

const SECRET = 'unit-test-session-secret-0123456789';
const jwt = new JwtService({});

const ADMIN_CLAIMS = {
  sub: 7,
  role: 'admin',
  adminRole: 'super',
  state: null,
  warehouseLocationId: 1,
};

describe('session token profile', () => {
  it('round-trips claims and exposes the jti as sid', () => {
    const token = signSession(jwt, SECRET, 'admin', ADMIN_CLAIMS, 1, 'sid-123');
    const claims = verifySession<typeof ADMIN_CLAIMS>(
      jwt,
      SECRET,
      'admin',
      token,
    );
    expect(claims).toMatchObject({ ...ADMIN_CLAIMS, sid: 'sid-123' });
  });

  it('rejects a token minted for another realm (pinned audience)', () => {
    const token = signSession(
      jwt,
      SECRET,
      'franchisee',
      { sub: 7, franchiseId: 'FR-1', role: 'franchisee' },
      1,
      'sid-123',
    );
    expect(verifySession(jwt, SECRET, 'admin', token)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const token = signSession(
      jwt,
      'some-other-secret',
      'admin',
      ADMIN_CLAIMS,
      1,
      'sid-123',
    );
    expect(verifySession(jwt, SECRET, 'admin', token)).toBeNull();
  });

  it('rejects an HS256 token without the session typ (pinned header)', () => {
    // Same secret/iss/aud but a plain JWT header — any other token species
    // signed with the shared secret must never pass as a session.
    const token = jwt.sign(
      { role: 'admin', sub: 7 } as any,
      {
        secret: SECRET,
        algorithm: 'HS256',
        expiresIn: '1h',
        issuer: 'ipa',
        audience: 'ipa:admin',
        jwtid: 'sid-123',
      } as any,
    );
    expect(verifySession(jwt, SECRET, 'admin', token)).toBeNull();
  });
});

describe('InMemorySessionStore', () => {
  it('touch re-arms a live record and reports a revoked one dead', async () => {
    const store = new InMemorySessionStore();
    await store.create('sid-1', 'admin:7', 60);
    await expect(store.touch('sid-1', 60)).resolves.toBe(true);
    await store.revoke('sid-1');
    await expect(store.touch('sid-1', 60)).resolves.toBe(false);
  });

  it('reports an idle-expired record dead', async () => {
    const store = new InMemorySessionStore();
    await store.create('sid-1', 'admin:7', 0);
    await expect(store.touch('sid-1', 60)).resolves.toBe(false);
  });

  it('revokeAllFor kills only the principal in question', async () => {
    const store = new InMemorySessionStore();
    await store.create('sid-a', 'franchisee:42', 60);
    await store.create('sid-b', 'franchisee:42', 60);
    await store.create('sid-c', 'franchisee:43', 60);
    await store.revokeAllFor('franchisee:42');
    await expect(store.touch('sid-a', 60)).resolves.toBe(false);
    await expect(store.touch('sid-b', 60)).resolves.toBe(false);
    await expect(store.touch('sid-c', 60)).resolves.toBe(true);
  });
});

describe('SessionGuardBase (via AdminJwtGuard)', () => {
  const config = {
    get: (key: string) =>
      key === 'session.secret'
        ? SECRET
        : key === 'session.idleMinutes'
          ? 45
          : undefined,
  };

  function makeSessions(overrides: Partial<Record<'touch', unknown>> = {}) {
    return {
      create: jest.fn(),
      touch: jest.fn().mockResolvedValue(true),
      revoke: jest.fn(),
      revokeAllFor: jest.fn(),
      ...overrides,
    };
  }

  function ctxWithCookies(cookies: Record<string, string>) {
    const req: Record<string, unknown> = { cookies };
    return {
      req,
      ctx: {
        switchToHttp: () => ({
          getRequest: () => req,
          getResponse: () => ({}),
        }),
      } as any,
    };
  }

  it('401s without a session cookie (store never consulted)', async () => {
    const sessions = makeSessions();
    const guard = new AdminJwtGuard(jwt, config as any, sessions as any);
    const { ctx } = ctxWithCookies({});
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.touch).not.toHaveBeenCalled();
  });

  it('401s on a garbage token', async () => {
    const guard = new AdminJwtGuard(jwt, config as any, makeSessions() as any);
    const { ctx } = ctxWithCookies({ adminSession: 'not-a-jwt' });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('401s when the signature is valid but the server-side record is gone', async () => {
    const sessions = makeSessions({
      touch: jest.fn().mockResolvedValue(false),
    });
    const guard = new AdminJwtGuard(jwt, config as any, sessions as any);
    const token = signSession(jwt, SECRET, 'admin', ADMIN_CLAIMS, 1, 'sid-9');
    const { ctx } = ctxWithCookies({ adminSession: token });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('503s (fails CLOSED) when the session store is unavailable', async () => {
    const sessions = makeSessions({
      touch: jest.fn().mockRejectedValue(new Error('redis down')),
    });
    const guard = new AdminJwtGuard(jwt, config as any, sessions as any);
    const token = signSession(jwt, SECRET, 'admin', ADMIN_CLAIMS, 1, 'sid-9');
    const { ctx } = ctxWithCookies({ adminSession: token });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('passes a live session, attaches req.user, and re-arms the idle window', async () => {
    const sessions = makeSessions();
    const guard = new AdminJwtGuard(jwt, config as any, sessions as any);
    const token = signSession(jwt, SECRET, 'admin', ADMIN_CLAIMS, 1, 'sid-9');
    const { ctx, req } = ctxWithCookies({ adminSession: token });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req['user']).toMatchObject({ ...ADMIN_CLAIMS, sid: 'sid-9' });
    // idle window from config (45 min), passed in seconds
    expect(sessions.touch).toHaveBeenCalledWith('sid-9', 45 * 60);
  });

  it('rejects a franchisee session presented in the admin cookie', async () => {
    const guard = new AdminJwtGuard(jwt, config as any, makeSessions() as any);
    const token = signSession(
      jwt,
      SECRET,
      'franchisee',
      { sub: 7, franchiseId: 'FR-1', role: 'franchisee' },
      1,
      'sid-9',
    );
    const { ctx } = ctxWithCookies({ adminSession: token });
    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
