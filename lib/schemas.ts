import { z } from "zod";

export const phaseSchema = z.enum(["LOBBY", "ANSWER", "GUESS", "REVEAL", "BOARD", "ENDED"]);
export const questionTypeSchema = z.enum(["YES_NO", "A_B", "SLIDER"]);
export const roomOptionsSchema = z.object({
  targetMinutes: z.union([z.literal(20), z.literal(30)]).default(20),
  packs: z.array(z.enum(["friends", "office", "college", "family"])).min(1).default(["friends"]),
  kindMode: z.boolean().default(true),
  chatMode: z.enum(["OFF", "SMART", "ALWAYS"]).default("SMART"),
  nameAlarm: z.boolean().default(false),
  roastLevel: z.enum(["Friendly", "Medium", "Savage"]).default("Friendly")
});
export const createRoomSchema = z.object({ nickname: z.string().trim().min(1).max(20), options: roomOptionsSchema.optional() });
export const joinRoomSchema = z.object({ nickname: z.string().trim().min(1).max(20) });
export const questionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("YES_NO"), text: z.string().trim().min(1).max(140) }),
  z.object({ type: z.literal("A_B"), text: z.string().trim().min(1).max(140), options: z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(40)]) }),
  z.object({ type: z.literal("SLIDER"), text: z.string().trim().min(1).max(140), unit: z.string().trim().min(1).max(24) })
]);
export const answerSchema = z.object({ qid: z.string().min(1), value: z.union([z.boolean(), z.number().min(0).max(100), z.string().max(40)]) });
export const advanceSchema = z.object({ expectedPhase: phaseSchema, expectedQIndex: z.number().int().nonnegative(), force: z.boolean().optional() });

export type Phase = z.infer<typeof phaseSchema>;
export type QuestionType = z.infer<typeof questionTypeSchema>;
export type RoomOptions = z.infer<typeof roomOptionsSchema>;
export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
export type QuestionInput = z.infer<typeof questionSchema>;
export type AnswerValue = z.infer<typeof answerSchema>["value"];
