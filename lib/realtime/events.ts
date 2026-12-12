import { z } from "zod";

export const eventSchemas = {
  phase: z.object({ phase: z.string(), qIndex: z.number(), endsAt: z.number().nullable() }),
  players: z.object({ count: z.number() }),
  counts: z.object({ answered: z.number(), guessed: z.number() }),
  chat: z.object({ id: z.string(), alias: z.string(), color: z.string(), text: z.string(), ts: z.number(), replyTo: z.string().optional() }),
  chat_deleted: z.object({ id: z.string() }),
  reaction: z.object({ msgId: z.string(), emoji: z.string(), count: z.number() }),
  accusation: z.object({ accId: z.string(), accuser: z.string(), nickname: z.string(), status: z.string() }),
  roast: z.object({ outcome: z.string(), text: z.string() }),
  tell: z.object({ alias: z.string(), ms: z.number() }),
  ended: z.object({}),
  alarm: z.object({ accId: z.string() })
};

export type RoomEvent = keyof typeof eventSchemas;
