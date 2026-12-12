const adjectives = ["Amber", "Brisk", "Clever", "Dapper", "Electric", "Friendly", "Golden", "Jolly", "Keen", "Lucky", "Mellow", "Nimble", "Peppy", "Quiet", "Rustic", "Sunny", "Thoughtful", "Upbeat", "Vivid", "Witty", "Bouncy", "Cosmic", "Dreamy", "Fuzzy", "Gentle", "Happy", "Inky", "Jaunty", "Kind", "Lively", "Misty", "Neat", "Olive", "Plucky", "Quick", "Rosy", "Silly", "Tidy", "Velvet", "Zesty"];
const animals = ["Badger", "Capybara", "Dolphin", "Falcon", "Gecko", "Hedgehog", "Ibis", "Jaguar", "Koala", "Lemur", "Marmot", "Narwhal", "Otter", "Panda", "Quokka", "Raven", "Sloth", "Tapir", "Urchin", "Viper", "Walrus", "Yak", "Zebra", "Alpaca", "Beaver", "Cricket", "Dragon", "Egret", "Ferret", "Gull", "Heron", "Iguana", "Jackal", "Kestrel", "Llama", "Manatee", "Newt", "Ocelot", "Parrot", "Robin"];

export function createAlias(existing: Set<string>, random: () => number = Math.random): string {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const alias = `${adjectives[Math.floor(random() * adjectives.length)]} ${animals[Math.floor(random() * animals.length)]}`;
    if (!existing.has(alias)) return alias;
  }
  return `Bright Guest ${Math.floor(random() * 10000)}`;
}

export function createColor(existing: Set<string>, random: () => number = Math.random): string {
  const colors = ["#D7F36A", "#FF775C", "#79D4C7", "#C6A4FF", "#FFC768", "#82B8FF", "#F59BC4", "#B2D68A"];
  return colors.find((color) => !existing.has(color)) ?? colors[Math.floor(random() * colors.length)];
}
