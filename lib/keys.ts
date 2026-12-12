const envName = process.env.VERCEL_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "development");
const allowedEnvironments = new Set(["production", "preview", "development"]);
export const namespace = `bb:${allowedEnvironments.has(envName) ? envName : "development"}`;

export const keys = {
  room: (code: string) => `${namespace}:room:${code}`,
  roomPrefix: (code: string) => `${namespace}:room:${code}:`,
  claim: (code: string) => `${namespace}:room:${code}:claim`,
  players: (code: string) => `${namespace}:room:${code}:players`,
  questions: (code: string) => `${namespace}:room:${code}:questions`,
  questionCount: (code: string) => `${namespace}:room:${code}:questioncount`,
  order: (code: string) => `${namespace}:room:${code}:order`,
  answers: (code: string, qid: string) => `${namespace}:room:${code}:answers:${qid}`,
  guesses: (code: string, qid: string) => `${namespace}:room:${code}:guesses:${qid}`,
  lock: (code: string, qIndex: number, phase: string) => `${namespace}:room:${code}:lock:${qIndex}:${phase}`,
  chat: (code: string) => `${namespace}:room:${code}:chat`,
  muted: (code: string) => `${namespace}:room:${code}:muted`,
  reports: (code: string, msgId: string) => `${namespace}:room:${code}:reports:${msgId}`,
  reporter: (code: string, msgId: string, reporterHash: string) => `${namespace}:room:${code}:reporter:${msgId}:${reporterHash}`,
  reportCount: (code: string, msgId: string) => `${namespace}:room:${code}:reportcount:${msgId}`,
  hidden: (code: string, msgId: string) => `${namespace}:room:${code}:hidden:${msgId}`,
  reacted: (code: string, msgId: string, emoji: string) => `${namespace}:room:${code}:reacted:${msgId}:${emoji}`,
  reactionCount: (code: string, msgId: string, emoji: string) => `${namespace}:room:${code}:reactioncount:${msgId}:${emoji}`,
  alarm: (code: string, playerId: string) => `${namespace}:room:${code}:alarm:${playerId}`,
  accusation: (code: string, accId: string) => `${namespace}:room:${code}:accuse:${accId}`,
  accusationPair: (code: string, pairHash: string) => `${namespace}:room:${code}:accusepair:${pairHash}`,
  accusationLock: (code: string, accId: string) => `${namespace}:room:${code}:accuselock:${accId}`,
  rateLimit: (identity: string) => `${namespace}:rl:${identity}`
};
