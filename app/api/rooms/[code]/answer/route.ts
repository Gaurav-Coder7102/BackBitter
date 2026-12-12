import { answerSchema } from "@/lib/schemas";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized, submitAnswer } from "@/lib/server/rooms";
import { publishRoom } from "@/lib/realtime/publish";

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const input = await request.json();
    if (!answerSchema.safeParse(input).success) return Response.json({ error: "invalid_submission" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "answer", 30, 60, authorized.player.id);
    if (limited) return limited;
    const result = await submitAnswer(request, code, input, "answer");
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "wrong_phase" || result.error === "already_submitted" ? 409 : 400 });
    await publishRoom(code, "counts", { answered: result.count, guessed: 0 });
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
