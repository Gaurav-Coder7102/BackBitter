import { advanceSchema } from "@/lib/schemas";
import { rateLimit } from "@/lib/server/ratelimit";
import { advanceRoom, getAuthorized } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const input = await request.json();
    if (!advanceSchema.safeParse(input).success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "advance", 60, 60, authorized.player.id);
    if (limited) return limited;
    const result = await advanceRoom(request, code, input);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : 409 });
    if ("ok" in result) {
      await publishRoom(code, result.phase === "ENDED" ? "ended" : "phase", result.phase === "ENDED" ? {} : { phase: result.phase, qIndex: result.qIndex, endsAt: result.phaseEndsAt });
    }
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
