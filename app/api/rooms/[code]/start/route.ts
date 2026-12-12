import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized, startRoom } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "start", 10, 60, authorized.player.id);
  if (limited) return limited;
  try {
    const result = await startRoom(request, code);
    if ("error" in result) {
      const status = result.error === "forbidden" ? 403 : result.error === "wrong_phase" || result.error === "need_more_players" ? 409 : 401;
      return Response.json({ error: result.error }, { status });
    }
    await publishRoom(code, "phase", { phase: result.phase, qIndex: 0, endsAt: result.phaseEndsAt });
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
