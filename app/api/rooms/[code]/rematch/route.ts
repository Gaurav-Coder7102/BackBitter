import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized, rematchRoom } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "rematch", 3, 60, authorized.player.id);
  if (limited) return limited;
  try {
    const result = await rematchRoom(request, code);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : 409 });
    await publishRoom(code, "phase", { phase: result.phase, qIndex: result.qIndex, endsAt: result.phaseEndsAt });
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
