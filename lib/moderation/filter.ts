import leoProfanity from "leo-profanity";
import extraWords from "../../data/words/extra.json";

export function isKindText(value: string, kindMode: boolean): boolean {
  if (!kindMode) return true;
  const filter = leoProfanity;
  filter.add([...extraWords]);
  return !filter.check(value);
}
