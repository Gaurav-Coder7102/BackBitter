import { questionSchema } from "@/lib/schemas";
import { rateLimit } from "@/lib/server/ratelimit";
import { addQuestion, getAuthorized } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

function status(error: string) {
  if (error === "unauthorized") return 401;
  if (error === "room_gone") return 404;
  if (error === "wrong_phase" || error === "question_limit") return 409;
  if (error === "kind_mode") return 422;
  return 400;
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const input = await request.json();
    const parsed = questionSchema.safeParse(input);
    if (!parsed.success) return Response.json({ error: "invalid_question" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "questions", 10, 60, authorized.player.id);
    if (limited) return limited;
    const result = await addQuestion(request, code, parsed.data);
    if ("error" in result) return Response.json({ error: result.error }, { status: status(result.error ?? "") });
    await publishRoom(code, "counts", { answered: 0, guessed: 0 });
    return Response.json(result, { status: 201 });
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
