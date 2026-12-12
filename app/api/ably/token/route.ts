import Ably from "ably";
import { namespace } from "@/lib/keys";
import { getAuthorized } from "@/lib/server/rooms";
import { rateLimit } from "@/lib/server/ratelimit";

export async function GET(request: Request) {
  const apiKey = process.env.ABLY_API_KEY;
  if (!apiKey || process.env.ABLY_DISABLED === "1") return Response.json({ error: "realtime_unavailable" }, { status: 503 });
  const url = new URL(request.url);
  const code = url.searchParams.get("code")?.toUpperCase();
  if (!code) return Response.json({ error: "invalid_request" }, { status: 400 });
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "ably-token", 120, 60, authorized.player.id);
  if (limited) return limited;
  try {
    const ably = new Ably.Rest({ key: apiKey });
    const roomChannel = `${namespace}:room:${code}`;
    const privateChannel = `${namespace}:player:${code}:${authorized.player.id}`;
    const tokenRequest = await ably.auth.createTokenRequest({
      clientId: authorized.player.id,
      capability: JSON.stringify({ [roomChannel]: ["subscribe"], [privateChannel]: ["subscribe"] })
    });
    return Response.json({ tokenRequest, channels: { room: roomChannel, private: privateChannel } });
  } catch {
    return Response.json({ error: "realtime_unavailable" }, { status: 503 });
  }
}
