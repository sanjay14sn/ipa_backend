import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';

/**
 * Thin Redis wrapper used for the refresh-token denylist (logout) and other
 * best-effort caching. Redis is treated as OPTIONAL: if it is unreachable the
 * service degrades to a no-op cache rather than blocking request handlers.
 *
 * Why this matters: `logout` is the only happy-path endpoint that *writes* to
 * Redis (the jti denylist). With node-redis's default offline queue, a command
 * issued while the client is disconnected is buffered and its promise never
 * settles — so a missing Redis made the logout request hang forever while every
 * other endpoint (which doesn't touch Redis) worked. The options below make
 * every Redis interaction fail fast instead of hanging, and the guards keep the
 * app fully functional without Redis (denylist simply disabled).
 */
@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: RedisClientType | null = null;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    const url = this.config.get<string>('redis.url');
    if (!url) return;

    const client = createClient({
      url,
      // Never buffer commands while disconnected — reject immediately so a
      // handler (e.g. logout) can't hang awaiting a command that will never
      // be flushed. Combined with the guards in get/set/del this degrades to
      // a no-op cache when Redis is down.
      disableOfflineQueue: true,
      socket: {
        connectTimeout: 3000,
        // Bound reconnection so the initial connect() rejects quickly when
        // Redis is unreachable (otherwise the default strategy retries
        // forever and onModuleInit — which bootstrap awaits — would hang).
        reconnectStrategy: (retries) =>
          retries > 5 ? false : Math.min(retries * 200, 1000),
      },
    }) as RedisClientType;

    // node-redis emits 'error' on connection failures. Without a listener an
    // unhandled 'error' event would crash the process — attach a no-op-ish
    // logger so a flaky/absent Redis can't take the server down.
    client.on('error', (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn('[RedisService] redis error:', msg);
    });

    try {
      await client.connect();
      this.client = client;
      console.log('[RedisService] connected');
    } catch (e) {
      // Leave this.client null so get/set/del are safe no-ops. The app runs
      // without Redis (refresh-token denylist disabled) instead of hanging
      // every request that touches the cache.
      this.client = null;
      const msg = e instanceof Error ? e.message : String(e);
      console.warn(`[RedisService] connect failed — cache disabled: ${msg}`);
      try {
        await client.destroy();
      } catch {
        /* client may already be closed */
      }
    }
  }

  async onModuleDestroy() {
    if (!this.client) return;
    try {
      await this.client.destroy();
    } catch {
      /* ignore teardown errors */
    } finally {
      this.client = null;
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.client) return null;
    try {
      const value = await this.client.get(key);
      return typeof value === 'string' ? value : null;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('[RedisService] get failed:', msg);
      return null;
    }
  }

  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    if (!this.client) return;
    try {
      if (ttlSec) await this.client.setEx(key, ttlSec, value);
      else await this.client.set(key, value);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('[RedisService] set failed:', msg);
    }
  }

  async del(key: string): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.del(key);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.warn('[RedisService] del failed:', msg);
    }
  }
}
