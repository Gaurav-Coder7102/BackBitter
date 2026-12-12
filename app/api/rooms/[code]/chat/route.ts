import { z } from "zod";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";
import { getChat, sendChat } from "@/lib/server/chat";

const sendSchema = z.object({ text: z.string().trim().min(1).max(200), replyTo: z.string().max(40).optional() });

export async function GET(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  const authorized = await getAuthorized(request, code);
  if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
  const limited = await rateLimit(request, "chat-history", 120, 60, authorized.player.id);
  if (limited) return limited;
  const result = await getChat(request, code);
  return "error" in result ? Response.json({ error: result.error }, { status: 401 }) : Response.json(result);
}

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const parsed = sendSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_message" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "chat-send", 1, 2, authorized.player.id);
    if (limited) return limited;
    const result = await sendChat(request, code, parsed.data.text, parsed.data.replyTo);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "unauthorized" ? 401 : result.error === "chat_locked" || result.error === "muted" ? 409 : 422 });
    return Response.json(result, { status: 201 });
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
