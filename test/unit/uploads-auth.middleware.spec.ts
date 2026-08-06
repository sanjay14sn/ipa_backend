import { JwtService } from '@nestjs/jwt';
import { signSession } from '@infra/auth/session';
import { InMemorySessionStore } from '@infra/auth/session-store';
import { createUploadsAuthMiddleware } from '@infra/auth/uploads-auth.middleware';

const SECRET = 'unit-test-session-secret-0123456789';
const IDLE_MINUTES = 60;
const jwt = new JwtService({});

const config = {
  get: (key: string) =>
    key === 'session.secret' ? SECRET : key === 'session.idleMinutes' ? IDLE_MINUTES : undefined,
} as any;

function makeRes() {
  const res: any = { statusCode: 0, body: undefined };
  res.status = jest.fn((code: number) => {
    res.statusCode = code;
    return res;
  });
  res.json = jest.fn((body: unknown) => {
    res.body = body;
    return res;
  });
  return res;
}

/** Ownership is exercised in its own describe block; default to allow here. */
const allowAll = { canRead: jest.fn().mockResolvedValue(true) } as any;

async function run(
  cookies: Record<string, string>,
  sessions: any = new InMemorySessionStore(),
  ownership: any = allowAll,
  reqPath = '/certificates/progression-1-template-1.pdf',
) {
  const mw = createUploadsAuthMiddleware({ jwt, config, sessions, ownership });
  const req: any = { cookies, path: reqPath };
  const res = makeRes();
  const next = jest.fn();
  await mw(req, res, next);
  return { res, next };
}

/** Mint a live session of `realm` and return its cookie value. */
async function liveSession(
  realm: 'admin' | 'franchisee' | 'ci',
  sessions: InMemorySessionStore,
  sid = `sid-${realm}`,
) {
  const claims = { sub: 7, role: realm === 'ci' ? 'course_instructor' : realm };
  const token = signSession(jwt, SECRET, realm, claims, 1, sid);
  await sessions.create(sid, `${realm}:7`, IDLE_MINUTES * 60);
  return token;
}

describe('uploads auth middleware (I1)', () => {
  it('rejects an anonymous request — the exploit this closes', async () => {
    const { res, next } = await run({});
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
    expect(res.body).toMatchObject({ success: false, code: 'UNAUTHORIZED' });
  });

  it('rejects a request with no cookies object at all', async () => {
    const mw = createUploadsAuthMiddleware({
      jwt,
      config,
      sessions: new InMemorySessionStore(),
      ownership: allowAll,
    });
    const res = makeRes();
    const next = jest.fn();
    await mw({ path: '/certificates/x.pdf' } as any, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('rejects a malformed cookie value', async () => {
    const { res, next } = await run({ franchiseeSession: 'not-a-jwt' });
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it.each(['admin', 'franchisee', 'ci'] as const)(
    'admits a live %s session',
    async (realm) => {
      const sessions = new InMemorySessionStore();
      const token = await liveSession(realm, sessions);
      const cookieName = {
        admin: 'adminSession',
        franchisee: 'franchiseeSession',
        ci: 'ciSession',
      }[realm];

      const { res, next } = await run({ [cookieName]: token }, sessions);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
    },
  );

  // A valid signature is not a live session — this is what makes logout and
  // admin deactivation actually cut off artifact access.
  it('rejects a revoked session whose JWT is still signature-valid', async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions, 'sid-revoked');
    await sessions.revoke('sid-revoked');

    const { res, next } = await run({ franchiseeSession: token }, sessions);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('rejects a token minted for another realm placed in this realm cookie', async () => {
    const sessions = new InMemorySessionStore();
    const sid = 'sid-cross';
    const token = signSession(
      jwt,
      SECRET,
      'franchisee',
      { sub: 7, role: 'franchisee' },
      1,
      sid,
    );
    await sessions.create(sid, 'franchisee:7', IDLE_MINUTES * 60);

    // Same live sid, but presented as the admin cookie: pinned audience fails.
    const { res, next } = await run({ adminSession: token }, sessions);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  it('rejects a token signed with a different secret', async () => {
    const sessions = new InMemorySessionStore();
    const sid = 'sid-forged';
    const token = signSession(
      jwt,
      'a-completely-different-secret-value-99',
      'franchisee',
      { sub: 7, role: 'franchisee' },
      1,
      sid,
    );
    await sessions.create(sid, 'franchisee:7', IDLE_MINUTES * 60);

    const { res, next } = await run({ franchiseeSession: token }, sessions);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(401);
  });

  // Matches SessionGuardBase: a store outage must never fall open, or
  // revocation would only hold while Redis is up.
  it('fails CLOSED with 503 when the session store throws', async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions, 'sid-outage');
    const broken = {
      touch: jest.fn().mockRejectedValue(new Error('redis down')),
    };

    const { res, next } = await run({ franchiseeSession: token }, broken);

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(503);
    expect(res.body).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });

  it('admits when a stale cookie for one realm sits beside a live one', async () => {
    const sessions = new InMemorySessionStore();
    const live = await liveSession('franchisee', sessions, 'sid-live');
    const dead = signSession(
      jwt,
      SECRET,
      'admin',
      { sub: 9, role: 'admin' },
      1,
      'sid-dead',
    );

    const { res, next } = await run(
      { adminSession: dead, franchiseeSession: live },
      sessions,
    );

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });
});

/**
 * A live session used to be sufficient, so any franchisee could read another
 * franchise's certificates, signed agreements and delivery challans by guessing
 * a filename — certificate paths are two sequential integers.
 */
describe('uploads ownership authorization', () => {
  it('serves an artifact the caller owns', async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions);
    const ownership = { canRead: jest.fn().mockResolvedValue(true) };

    const { next } = await run({ franchiseeSession: token }, sessions, ownership);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for another tenant's artifact, not 403", async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions);
    const ownership = { canRead: jest.fn().mockResolvedValue(false) };

    const { res, next } = await run(
      { franchiseeSession: token },
      sessions,
      ownership,
    );

    expect(next).not.toHaveBeenCalled();
    // 403 would confirm the file exists and re-open the enumeration oracle.
    expect(res.statusCode).toBe(404);
    expect(res.body).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('passes the normalised path and session principal to the resolver', async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions);
    const ownership = { canRead: jest.fn().mockResolvedValue(true) };

    await run(
      { franchiseeSession: token },
      sessions,
      ownership,
      '/delivery-challans/12-1699999999999.pdf',
    );

    expect(ownership.canRead).toHaveBeenCalledWith(
      expect.objectContaining({ realm: 'franchisee', sub: 7 }),
      'delivery-challans/12-1699999999999.pdf',
    );
  });

  it.each([
    '/../.env',
    '/certificates/../../.env',
    '/certificates/%2e%2e/%2e%2e/.env',
  ])('rejects traversal attempt %s before any lookup', async (badPath) => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions);
    const ownership = { canRead: jest.fn().mockResolvedValue(true) };

    const { res, next } = await run(
      { franchiseeSession: token },
      sessions,
      ownership,
      badPath,
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(404);
    // Ownership is resolved BY path, so traversal must be refused before the
    // lookup — otherwise one path is authorized and another is served.
    expect(ownership.canRead).not.toHaveBeenCalled();
  });

  it('fails CLOSED with 503 when the ownership probe throws', async () => {
    const sessions = new InMemorySessionStore();
    const token = await liveSession('franchisee', sessions);
    const ownership = {
      canRead: jest.fn().mockRejectedValue(new Error('db down')),
    };

    const { res, next } = await run(
      { franchiseeSession: token },
      sessions,
      ownership,
    );

    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(503);
  });
});
