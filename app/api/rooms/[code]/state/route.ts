import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized, getState } from "@/lib/server/rooms";

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const authorized = await getAuthorized(request, code.toUpperCase());
  if (authorized) {
    const limited = await rateLimit(request, "state", 120, 60, authorized.player.id);
    if (limited) return limited;
  }
  try {
    const result = await getState(request, code.toUpperCase());
    return "error" in result ? Response.json({ error: result.error }, { status: result.error === "room_gone" ? 404 : 401 }) : Response.json(result.state);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
