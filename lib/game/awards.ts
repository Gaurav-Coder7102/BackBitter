export interface AwardCandidate { id: string; nickname: string; score: number; correct: number; guesses: number; minority: number; majority: number; avgDistance: number; survived: number; bestTellMs: number | null; accusationsCorrect: number; accusationsWrong: number }

export function chemistryScore(correct: number, guesses: number): number {
  return guesses === 0 ? 0 : Math.round((correct / guesses) * 100);
}

export function computeAwards(players: AwardCandidate[]) {
  const accuracy = [...players].filter((player) => player.guesses >= 5).sort((a, b) => b.correct / b.guesses - a.correct / a.guesses)[0] ?? null;
  const minority = [...players].sort((a, b) => b.minority - a.minority)[0] ?? null;
  const majorityPick = [...players].sort((a, b) => b.majority - a.majority)[0] ?? null;
  const mystery = [...players].sort((a, b) => b.avgDistance - a.avgDistance)[0] ?? null;
  return {
    mindReader: accuracy,
    loneWolf: minority?.minority ? minority : null,
    openBook: majorityPick?.majority ? majorityPick : null,
    mysteryBox: mystery?.avgDistance ? mystery : null,
    pokerFace: [...players].sort((a, b) => b.survived - a.survived)[0]?.survived ? [...players].sort((a, b) => b.survived - a.survived)[0] : null,
    leakyTap: [...players].filter((player) => player.bestTellMs !== null).sort((a, b) => (a.bestTellMs ?? Infinity) - (b.bestTellMs ?? Infinity))[0] ?? null,
    sherlock: [...players].sort((a, b) => b.accusationsCorrect - a.accusationsCorrect)[0]?.accusationsCorrect ? [...players].sort((a, b) => b.accusationsCorrect - a.accusationsCorrect)[0] : null,
    wrongNumber: [...players].sort((a, b) => b.accusationsWrong - a.accusationsWrong)[0]?.accusationsWrong ? [...players].sort((a, b) => b.accusationsWrong - a.accusationsWrong)[0] : null
  };
}
