import type { Store } from "./types";

type Entry = { value: unknown; expiresAt: number | null };

export class MemoryStore implements Store {
  private readonly data = new Map<string, Entry>();
  constructor(private readonly now: () => number = Date.now) {}

  private read(key: string): Entry | undefined {
    const entry = this.data.get(key);
    if (entry?.expiresAt !== null && entry?.expiresAt !== undefined && entry.expiresAt <= this.now()) {
      this.data.delete(key);
      return undefined;
    }
    return entry;
  }
  private ensureHash(key: string): Map<string, string> {
    const current = this.read(key);
    if (!current) { const value = new Map<string, string>(); this.data.set(key, { value, expiresAt: null }); return value; }
    if (!(current.value instanceof Map)) throw new Error("WRONGTYPE");
    return current.value as Map<string, string>;
  }
  async get(key: string) { return String(this.read(key)?.value ?? "") || null; }
  async set(key: string, value: string) { const old = this.read(key); this.data.set(key, { value, expiresAt: old?.expiresAt ?? null }); }
  async setnx(key: string, value: string) { if (this.read(key)) return false; this.data.set(key, { value, expiresAt: null }); return true; }
  async hset(key: string, fields: Record<string, string>) { const map = this.ensureHash(key); for (const [field, value] of Object.entries(fields)) map.set(field, value); }
  async hsetnx(key: string, field: string, value: string) { const map = this.ensureHash(key); if (map.has(field)) return false; map.set(field, value); return true; }
  async hdel(key: string, field: string) { this.ensureHashIfExists(key)?.delete(field); }
  async hget(key: string, field: string) { return this.ensureHashIfExists(key)?.get(field) ?? null; }
  async hgetall(key: string) { return Object.fromEntries(this.ensureHashIfExists(key) ?? []); }
  async lpush(key: string, ...values: string[]) {
    const entry = this.read(key); const list = entry?.value ?? [];
    if (!Array.isArray(list)) throw new Error("WRONGTYPE");
    this.data.set(key, { value: [...values].reverse().concat(list), expiresAt: entry?.expiresAt ?? null });
  }
  async rpush(key: string, ...values: string[]) {
    const entry = this.read(key); const list = entry?.value ?? [];
    if (!Array.isArray(list)) throw new Error("WRONGTYPE");
    this.data.set(key, { value: [...list, ...values], expiresAt: entry?.expiresAt ?? null });
  }
  async ltrim(key: string, start: number, stop: number) { const entry = this.read(key); if (!entry) return; if (!Array.isArray(entry.value)) throw new Error("WRONGTYPE"); entry.value = (entry.value as string[]).slice(start, stop < 0 ? undefined : stop + 1); }
  async lrange(key: string, start: number, stop: number) { const entry = this.read(key); if (!entry) return []; if (!Array.isArray(entry.value)) throw new Error("WRONGTYPE"); return (entry.value as string[]).slice(start, stop < 0 ? undefined : stop + 1); }
  async sadd(key: string, ...values: string[]) { const entry = this.read(key); const set = entry?.value ?? new Set<string>(); if (!(set instanceof Set)) throw new Error("WRONGTYPE"); for (const value of values) set.add(value); this.data.set(key, { value: set, expiresAt: entry?.expiresAt ?? null }); }
  async sismember(key: string, value: string) { const entry = this.read(key); return entry?.value instanceof Set ? entry.value.has(value) : false; }
  async incr(key: string) { const entry = this.read(key); const value = Number(entry?.value ?? 0) + 1; this.data.set(key, { value, expiresAt: entry?.expiresAt ?? null }); return value; }
  async expireat(key: string, unixSeconds: number) { const entry = this.read(key); if (entry) { entry.expiresAt = unixSeconds * 1000; if (entry.expiresAt <= this.now()) this.data.delete(key); } }
  async ttl(key: string) { const entry = this.read(key); if (!entry) return -2; if (entry.expiresAt === null) return -1; return Math.max(0, Math.floor((entry.expiresAt - this.now()) / 1000)); }
  async del(key: string) { this.data.delete(key); }
  async scan(prefix: string) { return [...this.data.keys()].filter((key) => key.startsWith(prefix) && this.read(key) !== undefined); }
  private ensureHashIfExists(key: string) { const entry = this.read(key); if (!entry) return undefined; if (!(entry.value instanceof Map)) throw new Error("WRONGTYPE"); return entry.value as Map<string, string>; }
}
