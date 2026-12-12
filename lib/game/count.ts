export function estimateRoundSeconds(players: number): number {
  return (20 + 15 + Math.min(10 + 1.5 * players, 40) + 8) * 1.5;
}

export function questionCount(targetMinutes: number, players: number): number {
  return Math.max(6, Math.min(25, Math.floor((targetMinutes * 60) / estimateRoundSeconds(players))));
}
