import { OnModuleDestroy } from "@nestjs/common";
import { createClient, RedisClientType } from "redis";

export const SESSION_STORE = Symbol("SESSION_STORE");

/**
 * Server-side session records. A session is live iff `sess:{sid}` exists; the
 * record's TTL is the idle window, re-armed on every authenticated request.
 * The JWT's own `exp` stays the absolute cap, so a session ends at
 * min(last activity + idle, issue + SESSION_TTL_HOURS) — or immediately when
 * logout revokes the record.
 */
export interface SessionStore {
  /** Create the record at login. TTL = the idle window. */
  create(sid: string, principal: string, ttlSeconds: number): Promise<void>;
  /**
   * Liveness check + sliding renewal in one round trip. False = revoked or
   * idle-expired → the caller must reject.
   */
  touch(sid: string, ttlSeconds: number): Promise<boolean>;
  /** Revoke at logout. Idempotent — revoking an absent record is a no-op. */
  revoke(sid: string): Promise<void>;
  /** Revoke EVERY live session of one principal (e.g. after a password change). */
  revokeAllFor(principal: string): Promise<void>;
}

/**
 * Session validation must FAIL CLOSED: unlike RedisService (a best-effort
 * cache that degrades to a no-op), a command here rejects fast when Redis is
 * down (disableOfflineQueue) and the guard turns that into a 503 — never a
 * silent pass, or logout-revocation would only hold while Redis is up.
 * The connection is lazy and self-healing: a failed attempt is retried on the
 * next request instead of caching the rejection.
 */
export class RedisSessionStore implements SessionStore, OnModuleDestroy {
  private client: RedisClientType | null = null;
  private connecting: Promise<RedisClientType> | null = null;

  constructor(private readonly url: string) {}

  private key(sid: string): string {
    return `sess:${sid}`;
  }

  private conn(): Promise<RedisClientType> {
    if (this.client?.isReady) return Promise.resolve(this.client);
    if (!this.connecting) {
      const attempt = (async () => {
        const stale = this.client;
        this.client = null;
        if (stale) {
          try {
            stale.destroy();
          } catch {
            /* already closed */
          }
        }
        const client = createClient({
          url: this.url,
          disableOfflineQueue: true,
          socket: {
            connectTimeout: 3000,
            reconnectStrategy: (retries) =>
              retries > 5 ? false : Math.min(retries * 200, 1000),
          },
        }) as RedisClientType;
        // Without a listener an unhandled 'error' event would crash the process.
        client.on("error", (err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.warn("[RedisSessionStore] redis error:", msg);
        });
        await client.connect();
        this.client = client;
        return client;
      })();
      attempt.catch(() => {
        /* handled by callers awaiting the promise */
      });
      attempt.finally(() => {
        this.connecting = null;
      });
      this.connecting = attempt;
    }
    return this.connecting;
  }

  async onModuleDestroy() {
    if (!this.client) return;
    try {
      this.client.destroy();
    } catch {
      /* ignore teardown errors */
    } finally {
      this.client = null;
    }
  }

  async create(sid: string, principal: string, ttlSeconds: number): Promise<void> {
    const client = await this.conn();
    await client.set(this.key(sid), principal, { EX: ttlSeconds });
  }

  async touch(sid: string, ttlSeconds: number): Promise<boolean> {
    const client = await this.conn();
    const armed = await client.expire(this.key(sid), ttlSeconds);
    return armed === 1 || (armed as unknown) === true;
  }

  async revoke(sid: string): Promise<void> {
    const client = await this.conn();
    await client.del(this.key(sid));
  }

  async revokeAllFor(principal: string): Promise<void> {
    // SCAN-and-compare: sess:* keys number in the hundreds at this scale, and
    // revoke-all is a rare action — a reverse index isn't worth its upkeep.
    const client = await this.conn();
    let cursor: string | number = "0";
    do {
      const reply = await client.scan(cursor as never, {
        MATCH: "sess:*",
        COUNT: 200,
      });
      cursor = reply.cursor;
      if (reply.keys.length > 0) {
        const values = await client.mGet(reply.keys);
        const dead = reply.keys.filter((_, i) => values[i] === principal);
        if (dead.length > 0) await client.del(dead);
      }
    } while (String(cursor) !== "0");
  }
}

/**
 * Fallback when REDIS_URL is explicitly empty (e2e/unit tests). Mutations are
 * SYNCHRONOUS before the returned promise resolves so sync test helpers can
 * seed a session without racing the request (see test/helpers/auth.helper.ts).
 */
export class InMemorySessionStore implements SessionStore {
  private readonly records = new Map<
    string,
    { principal: string; expiresAt: number }
  >();

  create(sid: string, principal: string, ttlSeconds: number): Promise<void> {
    this.records.set(sid, {
      principal,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return Promise.resolve();
  }

  touch(sid: string, ttlSeconds: number): Promise<boolean> {
    const record = this.records.get(sid);
    if (!record || record.expiresAt <= Date.now()) {
      this.records.delete(sid);
      return Promise.resolve(false);
    }
    record.expiresAt = Date.now() + ttlSeconds * 1000;
    return Promise.resolve(true);
  }

  revoke(sid: string): Promise<void> {
    this.records.delete(sid);
    return Promise.resolve();
  }

  revokeAllFor(principal: string): Promise<void> {
    for (const [sid, record] of this.records) {
      if (record.principal === principal) this.records.delete(sid);
    }
    return Promise.resolve();
  }
}
