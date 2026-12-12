import type { AnswerValue, QuestionType } from "../schemas";

export function majority(values: AnswerValue[]): { values: AnswerValue[]; tied: boolean } | null {
  if (values.length === 0) return null;
  const counts = new Map<string, { value: AnswerValue; count: number }>();
  for (const value of values) {
    const key = JSON.stringify(value);
    const entry = counts.get(key);
    if (entry) entry.count += 1;
    else counts.set(key, { value, count: 1 });
  }
  const maximum = Math.max(...[...counts.values()].map(({ count }) => count));
  const winners = [...counts.values()].filter(({ count }) => count === maximum).map(({ value }) => value);
  return { values: winners, tied: winners.length > 1 };
}

export function average(values: AnswerValue[]): number | null {
  const numbers = values.filter((value): value is number => typeof value === "number");
  return numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
}

export function scoreGuess(type: QuestionType, guess: AnswerValue, answers: AnswerValue[]): { score: number; correct: boolean; result: AnswerValue | null } {
  if (answers.length === 0) return { score: 0, correct: false, result: null };
  if (type === "SLIDER") {
    const result = average(answers);
    if (result === null || typeof guess !== "number") return { score: 0, correct: false, result: null };
    const score = Math.max(0, Math.round(100 - Math.abs(guess - result)));
    return { score, correct: score === 100, result: Math.round(result) };
  }
  const result = majority(answers);
  if (!result) return { score: 0, correct: false, result: null };
  const correct = result.values.some((value) => JSON.stringify(value) === JSON.stringify(guess));
  return { score: correct ? 100 : 0, correct, result: result.values[0] };
}
