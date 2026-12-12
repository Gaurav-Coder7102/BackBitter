import Ably from "ably";
import { namespace } from "../keys";

let restClient: Ably.Rest | null = null;
function client() {
  const key = process.env.ABLY_API_KEY;
  if (!key) return null;
  restClient ??= new Ably.Rest({ key });
  return restClient;
}

export async function publishRoom(code: string, event: string, data: unknown) {
  try {
    const ably = client();
    if (!ably || process.env.ABLY_DISABLED === "1") return;
    await ably.channels.get(`${namespace}:room:${code}`).publish(event, data);
  } catch {
    console.error("realtime_publish_failed");
  }
}

export async function publishPlayer(code: string, playerId: string, event: string, data: unknown) {
  try {
    const ably = client();
    if (!ably || process.env.ABLY_DISABLED === "1") return;
    await ably.channels.get(`${namespace}:player:${code}:${playerId}`).publish(event, data);
  } catch {
    console.error("realtime_publish_failed");
  }
}
