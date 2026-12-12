import { createHash } from "node:crypto";
import { keys } from "../keys";
import { getStore } from "../store";

function digest(value: string): string {
  const salt = process.env.IP_HASH_SALT ?? (process.env.NODE_ENV === "production" ? "" : "local-development-only");
  if (!salt) throw new Error("IP_HASH_SALT is required in production.");
  return createHash("sha256").update(`${salt}:${value}`).digest("hex");
}

export async function rateLimit(request: Request, scope: string, max: number, windowSeconds: number, actor?: string): Promise<Response | null> {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? "unknown";
  const identity = digest(actor ? `${scope}:${actor}` : `${scope}:${ip}`);
  const key = keys.rateLimit(identity);
  const store = getStore();
  const count = await store.incr(key);
  if (count === 1) await store.expireat(key, Math.floor(Date.now() / 1000) + Math.min(windowSeconds, 3600));
  if (count > max) return Response.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": String(windowSeconds) } });
  return null;
}
