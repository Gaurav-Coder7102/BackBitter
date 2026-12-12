import type { Phase } from "../schemas";

export const phaseDurations = { ANSWER: 20, GUESS: 15, BOARD: 8 } as const;

export function phaseDurationSeconds(phase: Phase, activePlayers: number): number {
  if (process.env.NODE_ENV !== "production" && process.env.DEV_FAST === "1") return 3;
  if (phase === "ANSWER") return phaseDurations.ANSWER;
  if (phase === "GUESS") return phaseDurations.GUESS;
  if (phase === "REVEAL") return Math.min(10 + 1.5 * activePlayers, 40);
  if (phase === "BOARD") return phaseDurations.BOARD;
  return 0;
}

export function nextPhase(phase: Phase, qIndex: number, totalQuestions: number): { phase: Phase; qIndex: number } {
  if (phase === "ANSWER") return { phase: "GUESS", qIndex };
  if (phase === "GUESS") return { phase: "REVEAL", qIndex };
  if (phase === "REVEAL") return { phase: "BOARD", qIndex };
  if (phase === "BOARD") return qIndex + 1 >= totalQuestions ? { phase: "ENDED", qIndex } : { phase: "ANSWER", qIndex: qIndex + 1 };
  return { phase, qIndex };
}

export function shouldAdvanceEarly(phase: Phase, submitted: number, activePlayers: number): boolean {
  return (phase === "ANSWER" || phase === "GUESS") && activePlayers > 0 && submitted >= activePlayers;
}
