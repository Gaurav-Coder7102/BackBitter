export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  setnx(key: string, value: string): Promise<boolean>;
  hset(key: string, fields: Record<string, string>): Promise<void>;
  hsetnx(key: string, field: string, value: string): Promise<boolean>;
  hdel(key: string, field: string): Promise<void>;
  hget(key: string, field: string): Promise<string | null>;
  hgetall(key: string): Promise<Record<string, string>>;
  lpush(key: string, ...values: string[]): Promise<void>;
  rpush(key: string, ...values: string[]): Promise<void>;
  ltrim(key: string, start: number, stop: number): Promise<void>;
  lrange(key: string, start: number, stop: number): Promise<string[]>;
  sadd(key: string, ...values: string[]): Promise<void>;
  sismember(key: string, value: string): Promise<boolean>;
  incr(key: string): Promise<number>;
  expireat(key: string, unixSeconds: number): Promise<void>;
  ttl(key: string): Promise<number>;
  del(key: string): Promise<void>;
  scan(prefix: string): Promise<string[]>;
}
