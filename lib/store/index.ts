import type { Store } from "./types";
import { MemoryStore } from "./memory";
import { UpstashStore } from "./upstash";
import { readEnv } from "../env";

const globalStore = globalThis as typeof globalThis & { __backbiterStore?: Store };

export function getStore(): Store {
  if (globalStore.__backbiterStore) return globalStore.__backbiterStore;
  const env = readEnv();
  const url = env.redisUrl;
  const token = env.redisToken;
  if (url && token) {
    globalStore.__backbiterStore = new UpstashStore(url, token);
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("Redis is not configured. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.");
  } else {
    globalStore.__backbiterStore = new MemoryStore();
  }
  const store = globalStore.__backbiterStore;
  if (!store) throw new Error("Store initialization failed.");
  return store;
}
