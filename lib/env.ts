import "server-only";
import { z } from "zod";

const envSchema = z.object({
  redisUrl: z.string().url().optional(),
  redisToken: z.string().min(1).optional(),
  ablyApiKey: z.string().min(1).optional(),
  ipHashSalt: z.string().min(32).optional(),
  roomTtlSeconds: z.coerce.number().int().min(20).max(3600).default(3600),
  environment: z.enum(["production", "preview", "development"]).default("development")
});

export function readEnv() {
  const value = (name: string) => process.env[name]?.trim() || undefined;
  const env = envSchema.parse({
    redisUrl: value("UPSTASH_REDIS_REST_URL") ?? value("KV_REST_API_URL"),
    redisToken: value("UPSTASH_REDIS_REST_TOKEN") ?? value("KV_REST_API_TOKEN"),
    ablyApiKey: value("ABLY_API_KEY"),
    ipHashSalt: value("IP_HASH_SALT"),
    roomTtlSeconds: value("ROOM_TTL_SECONDS"),
    environment: value("VERCEL_ENV") ?? (process.env.NODE_ENV === "production" ? "production" : "development")
  });
  if (env.environment === "production" && (!env.redisUrl || !env.redisToken || !env.ipHashSalt)) {
    throw new Error("Production requires Upstash Redis credentials and IP_HASH_SALT.");
  }
  return env;
}
