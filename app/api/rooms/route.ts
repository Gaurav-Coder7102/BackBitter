import { createRoomSchema } from "@/lib/schemas";
import { isKindText } from "@/lib/moderation/filter";
import { rateLimit } from "@/lib/server/ratelimit";
import { createRoom } from "@/lib/server/rooms";

export async function POST(request: Request) {
  const limited = await rateLimit(request, "create", 3, 3600);
  if (limited) return limited;
  try {
    const parsed = createRoomSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    if (!isKindText(parsed.data.nickname, parsed.data.options?.kindMode ?? true)) return Response.json({ error: "kind_mode" }, { status: 422 });
    const result = await createRoom(parsed.data.nickname, parsed.data.options);
    return Response.json(result, { status: 201 });
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
