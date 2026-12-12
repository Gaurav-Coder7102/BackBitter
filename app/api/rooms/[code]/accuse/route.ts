import { z } from "zod";
import { accuse } from "@/lib/server/accusations";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";

const schema = z.object({ alias: z.string().min(1).max(40), guessedPlayerId: z.string().min(1).max(40) });

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "accuse", 3, 600, authorized.player.id);
    if (limited) return limited;
    const result = await accuse(request, code, parsed.data.alias, parsed.data.guessedPlayerId);
    if ("error" in result) return Response.json({ error: result.error }, { status: result.error === "disabled" ? 409 : result.error === "already_called" ? 409 : 400 });
    return Response.json(result, { status: 201 });
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
