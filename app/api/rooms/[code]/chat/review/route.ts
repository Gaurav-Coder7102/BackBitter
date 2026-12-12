import { z } from "zod";
import { reviewReportedChat } from "@/lib/server/chat";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";

const schema = z.object({ id: z.string().min(1).max(40), keep: z.boolean() });

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "chat-review", 30, 60, authorized.player.id);
    if (limited) return limited;
    const result = await reviewReportedChat(request, code, parsed.data.id, parsed.data.keep);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "forbidden" ? 403 : 404 });
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
