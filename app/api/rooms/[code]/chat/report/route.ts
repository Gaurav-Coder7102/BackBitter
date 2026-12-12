import { z } from "zod";
import { reportChat } from "@/lib/server/chat";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";

const schema = z.object({ id: z.string().min(1).max(40) });

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "chat-report", 20, 60, authorized.player.id);
    if (limited) return limited;
    const result = await reportChat(request, code, parsed.data.id);
    if ("error" in result) return Response.json({ error: result.error }, { status: 404 });
    return Response.json(result);
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
