const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export function makeRoomCode(random: () => number = Math.random): string {
  return Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
}
