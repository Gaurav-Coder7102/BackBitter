import { rateLimit } from "@/lib/server/ratelimit";
import { deleteQuestion, getAuthorized } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

export async function DELETE(request: Request, context: { params: Promise<{ code: string; qid: string }> }) {
  const { code: rawCode, qid } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "question-delete", 20, 60, authorized.player.id);
  if (limited) return limited;
  const result = await deleteQuestion(request, code, qid);
  if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : result.error === "wrong_phase" ? 409 : 401 });
  await publishRoom(code, "counts", { answered: 0, guessed: 0 });
  return Response.json(result);
}
