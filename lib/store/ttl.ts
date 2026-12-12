import { keys } from "../keys";
import type { Store } from "./types";

export async function expireAll(store: Store, code: string, expiresAt: number): Promise<void> {
  const roomKey = keys.room(code);
  const related = await store.scan(keys.roomPrefix(code));
  const normal = related.filter((key) => !key.includes(":lock:") && !key.includes(":alarm:") && !key.includes(":accuselock:"));
  await Promise.all([roomKey, ...normal].map((key) => store.expireat(key, expiresAt)));
}
