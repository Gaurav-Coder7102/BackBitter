import { Redis } from "@upstash/redis";
import type { Store } from "./types";

export class UpstashStore implements Store {
  private readonly redis: Redis;
  constructor(url: string, token: string) { this.redis = new Redis({ url, token }); }
  async get(key: string) { const value = await this.redis.get<string>(key); return value === null ? null : String(value); }
  async set(key: string, value: string) { await this.redis.set(key, value); }
  async setnx(key: string, value: string) { return (await this.redis.set(key, value, { nx: true })) === "OK"; }
  async hset(key: string, fields: Record<string, string>) { await this.redis.hset(key, fields); }
  async hsetnx(key: string, field: string, value: string) { return (await this.redis.hsetnx(key, field, value)) === 1; }
  async hdel(key: string, field: string) { await this.redis.hdel(key, field); }
  async hget(key: string, field: string) { const value = await this.redis.hget<string>(key, field); return value === null ? null : String(value); }
  async hgetall(key: string) { return await this.redis.hgetall<Record<string, string>>(key) ?? {}; }
  async lpush(key: string, ...values: string[]) { if (values.length) await this.redis.lpush(key, ...values); }
  async rpush(key: string, ...values: string[]) { if (values.length) await this.redis.rpush(key, ...values); }
  async ltrim(key: string, start: number, stop: number) { await this.redis.ltrim(key, start, stop); }
  async lrange(key: string, start: number, stop: number) { return await this.redis.lrange<string>(key, start, stop); }
  async sadd(key: string, ...values: string[]) { if (values.length) await this.redis.sadd(key, values[0], ...values.slice(1)); }
  async sismember(key: string, value: string) { return (await this.redis.sismember(key, value)) === 1; }
  async incr(key: string) { return await this.redis.incr(key); }
  async expireat(key: string, unixSeconds: number) { await this.redis.expireat(key, unixSeconds); }
  async ttl(key: string) { return await this.redis.ttl(key); }
  async del(key: string) { await this.redis.del(key); }
  async scan(prefix: string) {
    const found: string[] = [];
    let cursor = 0;
    do {
      const [next, batch] = await this.redis.scan(cursor, { match: `${prefix}*`, count: 100 });
      cursor = Number(next);
      found.push(...batch);
    } while (cursor !== 0);
    return found;
  }
}
