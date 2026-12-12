const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
export {};
const args = process.argv.slice(2);
const valueAfter = (flag: string, fallback: string) => {
  const index = args.indexOf(flag);
  return index >= 0 ? args[index + 1] ?? fallback : fallback;
};
const playerCount = Math.max(3, Math.min(30, Number(valueAfter("--players", "5"))));
const targetMinutes = Number(valueAfter("--target", "20")) === 30 ? 30 : 20;

type Credentials = { playerId: string; playerSecret: string };
type RoomState = { phase: string; qIndex: number; totalQuestions: number; question?: { id: string; type: string; options?: [string, string] } };
const call = async (path: string, method = "GET", credentials?: Credentials, body?: unknown) => {
  const response = await fetch(`${baseUrl}${path}`, { method, headers: { ...(credentials ? { "x-player-id": credentials.playerId, "x-player-secret": credentials.playerSecret } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return data;
};

const startedAt = Date.now();
const created = await call("/api/rooms", "POST", undefined, { nickname: "Simulator host", options: { targetMinutes, packs: ["friends"], kindMode: true, chatMode: "OFF", nameAlarm: false, roastLevel: "Friendly" } }) as { code: string; credentials: Credentials };
const players = [created.credentials];
for (let index = 1; index < playerCount; index += 1) {
  const joined = await call(`/api/rooms/${created.code}/join`, "POST", undefined, { nickname: `Simulator ${index + 1}` }) as { credentials: Credentials };
  players.push(joined.credentials);
}
await call(`/api/rooms/${created.code}/start`, "POST", created.credentials, {});
let transitions = 0;
while (transitions < 200) {
  const state = await call(`/api/rooms/${created.code}/state`, "GET", created.credentials) as RoomState;
  if (state.phase === "ENDED") break;
  if (state.phase === "ANSWER" || state.phase === "GUESS") {
    const question = state.question;
    if (!question) throw new Error("Current question is missing");
    for (let index = 0; index < players.length; index += 1) {
      const value = question.type === "YES_NO" ? index % 2 === 0 : question.type === "A_B" ? question.options?.[index % 2] ?? "" : (index * 17) % 101;
      await call(`/api/rooms/${created.code}/${state.phase === "ANSWER" ? "answer" : "guess"}`, "POST", players[index], { qid: question.id, value });
    }
    await call(`/api/rooms/${created.code}/advance`, "POST", created.credentials, { expectedPhase: state.phase, expectedQIndex: state.qIndex, force: true });
  } else {
    await call(`/api/rooms/${created.code}/advance`, "POST", created.credentials, { expectedPhase: state.phase, expectedQIndex: state.qIndex, force: true });
  }
  transitions += 1;
}
const finalState = await call(`/api/rooms/${created.code}/state`, "GET", created.credentials) as RoomState;
if (finalState.phase !== "ENDED") throw new Error("Simulation did not reach ENDED");
console.info(`Simulation finished: ${playerCount} players, ${finalState.totalQuestions} questions, ${Math.round((Date.now() - startedAt) / 1000)}s.`);
