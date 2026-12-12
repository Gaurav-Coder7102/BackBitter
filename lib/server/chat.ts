import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import { keys } from "../keys";
import { isKindText } from "../moderation/filter";
import { getStore } from "../store";
import type { Store } from "../store/types";
import { expireAll } from "../store/ttl";
import { authorize, parsePlayer } from "./auth";
import { addQuestion } from "./rooms";
import { publishRoom } from "../realtime/publish";

export const chatEmojis = ["💛", "😂", "😮", "👀", "🔥", "👏"] as const;
export interface ChatMessage { id: string; alias: string; color: string; text: string; ts: number; replyTo?: string }

function parseMessage(raw: string): ChatMessage { return JSON.parse(raw) as ChatMessage; }
function reporterHash(playerId: string) {
  const salt = process.env.IP_HASH_SALT ?? (process.env.NODE_ENV === "production" ? "" : "local-development-only");
  if (!salt) throw new Error("IP_HASH_SALT is required in production.");
  return createHash("sha256").update(`${salt}:${playerId}`).digest("hex");
}

async function findMessage(store: Store, code: string, id: string) {
  const list = await store.lrange(keys.chat(code), 0, 199);
  const raw = list.find((entry) => parseMessage(entry).id === id);
  return raw ? parseMessage(raw) : null;
}

function chatOpen(mode: string, phase: string) {
  if (mode === "OFF") return false;
  return mode !== "SMART" || (phase !== "ANSWER" && phase !== "GUESS");
}

export async function getChat(request: Request, code: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (authorized.room.options.chatMode === "OFF") return { messages: [], locked: true };
  const store = getStore();
  const all = await store.lrange(keys.chat(code), 0, 199);
  const visible: ChatMessage[] = [];
  const hiddenForHost: ChatMessage[] = [];
  for (const raw of all.slice(0, 50)) {
    const message = parseMessage(raw);
    if (await store.get(keys.hidden(code, message.id))) {
      if (authorized.room.hostId === authorized.player.id) hiddenForHost.push(message);
      continue;
    }
    visible.push(message);
  }
  const hydrate = async (message: ChatMessage, hidden = false) => {
    const reactions = await Promise.all(chatEmojis.map(async (emoji) => [emoji, Number(await store.get(keys.reactionCount(code, message.id, emoji)) ?? "0")] as const));
    return { ...message, hidden, reactions: Object.fromEntries(reactions) };
  };
  const messages = await Promise.all(visible.reverse().map((message) => hydrate(message)));
  const reported = authorized.room.hostId === authorized.player.id ? await Promise.all(hiddenForHost.reverse().map((message) => hydrate(message, true))) : [];
  return { messages, reported, locked: !chatOpen(authorized.room.options.chatMode, authorized.room.phase) };
}

export async function sendChat(request: Request, code: string, text: string, replyTo?: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player } = authorized;
  if (!chatOpen(room.options.chatMode, room.phase)) return { error: "chat_locked" as const };
  if (!isKindText(text, room.options.kindMode)) return { error: "kind_mode" as const };
  const store = getStore();
  if (await store.sismember(keys.muted(code), player.alias)) return { error: "muted" as const };
  if (replyTo && !await findMessage(store, code, replyTo)) return { error: "reply_missing" as const };
  const message: ChatMessage = { id: nanoid(12), alias: player.alias, color: player.color, text, ts: Date.now(), ...(replyTo ? { replyTo } : {}) };
  await store.lpush(keys.chat(code), JSON.stringify(message));
  await store.ltrim(keys.chat(code), 0, 199);
  await expireAll(store, code, room.expiresAt);
  await publishRoom(code, "chat", message);
  const alarm = await store.get(keys.alarm(code, player.id));
  if (alarm) {
    const alarmAt = Number(alarm);
    const reactionMs = Date.now() - alarmAt;
    if (reactionMs < 3000 && reactionMs >= 0) {
      await publishRoom(code, "tell", { alias: player.alias, ms: reactionMs });
      player.stats.bestTellMs = player.stats.bestTellMs === null ? reactionMs : Math.min(player.stats.bestTellMs, reactionMs);
      await store.hset(keys.players(code), { [player.id]: JSON.stringify(player) });
    }
    await store.del(keys.alarm(code, player.id));
  }
  return { message };
}

export async function deleteChat(request: Request, code: string, id: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (authorized.room.hostId !== authorized.player.id) return { error: "forbidden" as const };
  const store = getStore();
  const list = await store.lrange(keys.chat(code), 0, 199);
  const remaining = list.filter((raw) => parseMessage(raw).id !== id);
  if (remaining.length === list.length) return { error: "message_missing" as const };
  await store.del(keys.chat(code));
  if (remaining.length) await store.lpush(keys.chat(code), ...remaining.reverse());
  await expireAll(store, code, authorized.room.expiresAt);
  await publishRoom(code, "chat_deleted", { id });
  return { ok: true };
}

export async function muteAlias(request: Request, code: string, alias: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (authorized.room.hostId !== authorized.player.id) return { error: "forbidden" as const };
  const players = Object.values(await getStore().hgetall(keys.players(code))).map(parsePlayer);
  if (!players.some((player) => player.alias === alias)) return { error: "alias_missing" as const };
  const store = getStore();
  await store.sadd(keys.muted(code), alias);
  await expireAll(store, code, authorized.room.expiresAt);
  return { ok: true };
}

export async function reportChat(request: Request, code: string, id: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const store = getStore();
  if (!await findMessage(store, code, id)) return { error: "message_missing" as const };
  const reporter = reporterHash(authorized.player.id);
  const reporterKey = keys.reporter(code, id, reporter);
  if (!await store.setnx(reporterKey, "1")) return { reported: true, hidden: Boolean(await store.get(keys.hidden(code, id))) };
  const count = await store.incr(keys.reportCount(code, id));
  const hidden = count >= 3;
  if (hidden) await store.set(keys.hidden(code, id), "1");
  await expireAll(store, code, authorized.room.expiresAt);
  return { reported: true, hidden };
}

export async function reviewReportedChat(request: Request, code: string, id: string, keep: boolean) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (authorized.room.hostId !== authorized.player.id) return { error: "forbidden" as const };
  const store = getStore();
  const message = await findMessage(store, code, id);
  if (!message) return { error: "message_missing" as const };
  if (!keep) return deleteChat(request, code, id);
  await store.del(keys.hidden(code, id));
  await expireAll(store, code, authorized.room.expiresAt);
  await publishRoom(code, "chat", message);
  return { ok: true, restored: true };
}

export async function reactToChat(request: Request, code: string, id: string, emoji: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (!chatOpen(authorized.room.options.chatMode, authorized.room.phase)) return { error: "chat_locked" as const };
  if (!chatEmojis.includes(emoji as typeof chatEmojis[number])) return { error: "invalid_reaction" as const };
  const store = getStore();
  if (!await findMessage(store, code, id)) return { error: "message_missing" as const };
  const reactedKey = keys.reacted(code, id, `${emoji}:${reporterHash(authorized.player.id)}`);
  if (!await store.setnx(reactedKey, "1")) return { count: Number(await store.get(keys.reactionCount(code, id, emoji)) ?? "0") };
  const count = await store.incr(keys.reactionCount(code, id, emoji));
  await expireAll(store, code, authorized.room.expiresAt);
  await publishRoom(code, "reaction", { msgId: id, emoji, count });
  return { count };
}

export async function addChatQuestion(request: Request, code: string, id: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const message = await findMessage(getStore(), code, id);
  if (!message) return { error: "message_missing" as const };
  if (message.text.length > 140) return { error: "question_too_long" as const };
  return addQuestion(request, code, { type: "YES_NO", text: message.text });
}
