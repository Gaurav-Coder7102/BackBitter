import { Redis } from "@upstash/redis";
import { namespace } from "../lib/keys";

const redis = Redis.fromEnv();
const now = Math.floor(Date.now() / 1000);
const keysFound: string[] = [];
let cursor = 0;
do {
  const [next, batch] = await redis.scan(cursor, { match: `${namespace}:room:*`, count: 200 });
  cursor = Number(next);
  keysFound.push(...batch);
} while (cursor !== 0);

const roomCodes = new Set(keysFound.map((key) => key.match(/:room:([^:]+)(?::|$)/)?.[1]).filter((code): code is string => Boolean(code)));
const errors: string[] = [];
for (const code of roomCodes) {
  const roomKey = `${namespace}:room:${code}`;
  const expiresAt = Number(await redis.hget(roomKey, "expiresAt"));
  if (!Number.isFinite(expiresAt)) { errors.push(`${code}: missing room expiry`); continue; }
  for (const key of keysFound.filter((candidate) => candidate === roomKey || candidate.startsWith(`${roomKey}:`))) {
    const ttl = await redis.ttl(key);
    if (ttl < 0 || ttl > expiresAt - now + 5) errors.push(`${code}: key has invalid TTL (${ttl}s)`);
  }
}

const limiterKeys: string[] = [];
cursor = 0;
do {
  const [next, batch] = await redis.scan(cursor, { match: `${namespace}:rl:*`, count: 200 });
  cursor = Number(next);
  limiterKeys.push(...batch);
} while (cursor !== 0);
for (const key of limiterKeys) {
  const ttl = await redis.ttl(key);
  if (ttl < 0 || ttl > 3600) errors.push("rate_limit: invalid TTL");
}

if (errors.length) {
  for (let index = 0; index < errors.length; index += 1) console.error("ttl_audit_failed");
  process.exitCode = 1;
} else {
  console.info(`TTL audit passed for ${roomCodes.size} room(s).`);
}
