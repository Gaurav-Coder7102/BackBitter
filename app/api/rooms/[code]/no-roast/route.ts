import { z } from "zod";
import { setNoRoast } from "@/lib/server/accusations";
import { rateLimit } from "@/lib/server/ratelimit";
import { getAuthorized } from "@/lib/server/rooms";

const schema = z.object({ enabled: z.boolean() });

export async function POST(request: Request, context: { params: Promise<{ code: string }> }) {
  const { code: rawCode } = await context.params;
  const code = rawCode.toUpperCase();
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "invalid_request" }, { status: 400 });
    const authorized = await getAuthorized(request, code);
    if (!authorized) return Response.json({ error: "unauthorized" }, { status: 401 });
    const limited = await rateLimit(request, "no-roast", 20, 60, authorized.player.id);
    if (limited) return limited;
    return Response.json(await setNoRoast(request, code, parsed.data.enabled));
  } catch {
    return Response.json({ error: "request_failed" }, { status: 500 });
  }
}
