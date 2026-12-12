import { joinRoomSchema } from "@/lib/schemas";
import { rateLimit } from "@/lib/server/ratelimit";
import { joinRoom } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

const statuses: Record<string, number> = { room_gone: 404, game_in_progress: 409, room_full: 409, nickname_taken: 409, kind_mode: 422 };

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code } = await context.params;
  const limited = await rateLimit(request, "join", 20, 60);
  if (limited) return limited;
  try {
    const parsed = joinRoomSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const result = await joinRoom(code.toUpperCase(), parsed.data.nickname);
    if ("error" in result) return Response.json({ error: result.error }, { status: statuses[result.error ?? ""] ?? 400 });
    await publishRoom(code.toUpperCase(), "players", { count: result.count });
    return Response.json({ code: result.code, credentials: result.credentials }, { status: 201 });
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
