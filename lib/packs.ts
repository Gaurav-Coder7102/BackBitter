import friends from "../data/packs/friends.json";
import office from "../data/packs/office.json";
import college from "../data/packs/college.json";
import family from "../data/packs/family.json";
import { questionSchema } from "./schemas";

const packs = { friends, office, college, family };
export type PackName = keyof typeof packs;

export function loadPack(name: PackName) {
  return packs[name].map((question) => questionSchema.parse(question));
}
