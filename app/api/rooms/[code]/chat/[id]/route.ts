import { rateLimit } from "@/lib/server/ratelimit";
import { deleteChat } from "@/lib/server/chat";
import { getAuthorized } from "@/lib/server/rooms";

export async function DELETE(request: Request, context: { params: Promise<{ code: string; id: string }> }) {
  const { code: rawCode, id } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "chat-delete", 30, 60, authorized.player.id);
  if (limited) return limited;
  const result = await deleteChat(request, code, id);
  if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : 404 });
  return Response.json(result);
}
