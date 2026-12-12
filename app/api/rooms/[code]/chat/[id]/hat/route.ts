import { addChatQuestion } from "@/lib/server/chat";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";

export async function POST(request: Request, context: { params: Promise<{ code: string; id: string }> }) {
  const { code: rawCode, id } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "chat-hat", 10, 60, authorized.player.id);
  if (limited) return limited;
  const result = await addChatQuestion(request, code, id);
  if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "question_limit" || result.error === "wrong_phase" ? 409 : 400 });
  return Response.json(result, { status: 201 });
}
