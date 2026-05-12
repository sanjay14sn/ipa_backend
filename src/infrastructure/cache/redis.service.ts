import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';

@Injectable()
export class RedisService implements OnModuleInit {
  private client: RedisClientType | null = null;

  constructor(private readonly config: ConfigService) {}

  async onModuleInit() {
    try {
      const url = this.config.get<string>('redis.url');
      if (!url) return;
      this.client = createClient({ url }) as RedisClientType;
      await this.client.connect();
    } catch (e) {
      console.warn('[RedisService] connect failed', e);
    }
  }

  async get(key: string): Promise<string | null> {
    if (!this.client) return null;
    const value = await this.client.get(key);
    if (value == null || typeof value !== 'string') return null;
    return value;
  }

  async set(key: string, value: string, ttlSec?: number): Promise<void> {
    if (!this.client) return;
    if (ttlSec) await this.client.setEx(key, ttlSec, value);
    else await this.client.set(key, value);
  }

  async del(key: string): Promise<void> {
    if (!this.client) return;
    await this.client.del(key);
  }
}
