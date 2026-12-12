import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import { keys } from "../keys";
import { selectRoast, type RoastLevel, type RoastOutcome, type RoastVariables } from "../game/roast";
import friendly from "../../data/roasts/friendly.json";
import medium from "../../data/roasts/medium.json";
import savage from "../../data/roasts/savage.json";
import { getStore } from "../store";
import { expireAll } from "../store/ttl";
import { authorize, parsePlayer, type PrivatePlayer } from "./auth";
import { publishPlayer, publishRoom } from "../realtime/publish";

const roastTemplates = { Friendly: friendly, Medium: medium, Savage: savage };
type Templates = typeof friendly;
function hashPair(alias: string, playerId: string) { return createHash("sha256").update(`${alias}:${playerId}`).digest("hex"); }
function readPlayerMap(raw: Record<string, string>) { return Object.entries(raw).map(([id, value]) => ({ id, player: parsePlayer(value) })); }

function roast(level: RoastLevel, outcome: RoastOutcome, variables: RoastVariables, noRoast: boolean) {
  if (noRoast) return outcome === "survivor" ? "You kept your cool. Nice one." : "A point for the mystery. Keep playing.";
  const templates = roastTemplates[level] as Templates;
  return selectRoast(templates[outcome], Math.floor(Math.random() * templates[outcome].length), variables);
}

export async function accuse(request: Request, code: string, alias: string, guessedPlayerId: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player: accuser } = authorized;
  if (!room.options.nameAlarm || room.options.chatMode === "OFF" || (room.options.chatMode === "SMART" && ["ANSWER", "GUESS"].includes(room.phase))) return { error: "disabled" as const };
  const store = getStore();
  const players = readPlayerMap(await store.hgetall(keys.players(code)));
  const aliasOwner = players.find(({ player }) => player.alias === alias);
  const target = players.find(({ id }) => id === guessedPlayerId);
  if (!aliasOwner || !target) return { error: "invalid_target" as const };
  if (aliasOwner.id === accuser.id || target.id === accuser.id || aliasOwner.player.caught || target.player.caught) return { error: "invalid_target" as const };
  const pairKey = keys.accusationPair(code, hashPair(alias, target.id));
  if (!await store.setnx(pairKey, "1")) return { error: "already_called" as const };
  const accId = nanoid(12);
  const now = Date.now();
  const resolveAt = now + 8000;
  await store.hset(keys.accusation(code, accId), { accuserId: accuser.id, accuserAlias: accuser.alias, alias, guessedPlayerId: target.id, resolveAt: String(resolveAt), status: "pending" });
  await store.set(keys.alarm(code, aliasOwner.id), String(now));
  await expireAll(store, code, room.expiresAt);
  await store.expireat(keys.alarm(code, aliasOwner.id), Math.min(room.expiresAt, Math.floor(now / 1000) + 60));
  await publishRoom(code, "accusation", { accId, accuser: accuser.alias, nickname: target.player.nickname, status: "pending" });
  await publishPlayer(code, aliasOwner.id, "alarm", { accId });
  return { accId, resolveAt };
}

export async function resolveAccusation(request: Request, code: string, accId: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const store = getStore();
  const accusationKey = keys.accusation(code, accId);
  const accusation = await store.hgetall(accusationKey);
  if (!accusation.status) return { error: "accusation_missing" as const };
  if (accusation.status !== "pending") return { ok: true, status: accusation.status };
  if (Date.now() < Number(accusation.resolveAt)) return { error: "too_early" as const };
  if (!await store.setnx(keys.accusationLock(code, accId), "1")) return { ok: true, status: "pending" };
  await store.expireat(keys.accusationLock(code, accId), Math.floor(Date.now() / 1000) + 10);
  const players = readPlayerMap(await store.hgetall(keys.players(code)));
  const owner = players.find(({ player }) => player.alias === accusation.alias);
  const accuser = players.find(({ id }) => id === accusation.accuserId);
  const named = players.find(({ id }) => id === accusation.guessedPlayerId);
  if (!owner || !accuser || !named) return { error: "player_missing" as const };
  const correct = owner.id === named.id;
  const level = authorized.room.options.roastLevel;
  const placeholders: RoastVariables = { name: correct ? owner.player.alias : named.player.alias, ms: Math.max(0, Number(accusation.resolveAt) - Number(await store.get(keys.alarm(code, owner.id)) ?? accusation.resolveAt)), accuser: accuser.player.alias };
  if (correct) {
    accuser.player.score += 100;
    accuser.player.stats.accusationsCorrect += 1;
    owner.player.caught = true;
    await store.hset(keys.players(code), { [accuser.id]: JSON.stringify(accuser.player), [owner.id]: JSON.stringify(owner.player) });
    const text = roast(level, "caught", placeholders, owner.player.noRoast);
    await publishRoom(code, "roast", { outcome: "caught", text });
  } else {
    accuser.player.score = Math.max(0, accuser.player.score - 50);
    accuser.player.stats.accusationsWrong += 1;
    named.player.score += 50;
    named.player.stats.survived += 1;
    await store.hset(keys.players(code), { [accuser.id]: JSON.stringify(accuser.player), [named.id]: JSON.stringify(named.player) });
    await publishRoom(code, "roast", { outcome: "wrongAccuser", text: roast(level, "wrongAccuser", { ...placeholders, name: accuser.player.alias }, accuser.player.noRoast) });
    await publishRoom(code, "roast", { outcome: "survivor", text: roast(level, "survivor", { ...placeholders, name: named.player.alias }, named.player.noRoast) });
  }
  await store.hset(accusationKey, { status: correct ? "caught" : "wrong" });
  await expireAll(store, code, authorized.room.expiresAt);
  await publishRoom(code, "phase", { phase: authorized.room.phase, qIndex: authorized.room.qIndex, endsAt: authorized.room.phaseEndsAt });
  return { ok: true, status: correct ? "caught" : "wrong" };
}

export async function setNoRoast(request: Request, code: string, enabled: boolean) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const player: PrivatePlayer = authorized.player;
  player.noRoast = enabled;
  const store = getStore();
  await store.hset(keys.players(code), { [player.id]: JSON.stringify(player) });
  await expireAll(store, code, authorized.room.expiresAt);
  return { noRoast: enabled };
}
