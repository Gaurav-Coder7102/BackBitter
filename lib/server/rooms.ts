import { nanoid } from "nanoid";
import { keys } from "../keys";
import { createAlias, createColor } from "../game/alias";
import { makeRoomCode } from "../game/code";
import { estimateRoundSeconds, questionCount } from "../game/count";
import { nextPhase, phaseDurationSeconds, shouldAdvanceEarly } from "../game/phase";
import { average, majority, scoreGuess } from "../game/scoring";
import { chemistryScore, computeAwards } from "../game/awards";
import { isKindText } from "../moderation/filter";
import { loadPack } from "../packs";
import { advanceSchema, answerSchema, questionSchema, roomOptionsSchema, type AnswerValue, type Phase } from "../schemas";
import type { Question, RoomRecord, StoredSubmission } from "../types";
import { authorize, newCredentials, newPlayerStats, parsePlayer, type PrivatePlayer } from "./auth";
import { getStore } from "../store";
import type { Store } from "../store/types";
import { expireAll } from "../store/ttl";
import { publishRoom } from "../realtime/publish";

const nowSeconds = () => Math.floor(Date.now() / 1000);
const roomTtl = () => {
  const configured = Number(process.env.ROOM_TTL_SECONDS ?? 3600);
  return Math.max(20, Math.min(3600, Number.isFinite(configured) ? configured : 3600));
};
function roomFromHash(code: string, data: Record<string, string>): RoomRecord | null {
  if (!data.phase) return null;
  return {
    code,
    phase: data.phase as Phase,
    qIndex: Number(data.qIndex),
    phaseEndsAt: data.phaseEndsAt ? Number(data.phaseEndsAt) : null,
    expiresAt: Number(data.expiresAt),
    hostId: data.hostId,
    totalQuestions: Number(data.totalQuestions),
    startedAt: data.startedAt ? Number(data.startedAt) : null,
    options: roomOptionsSchema.parse(JSON.parse(data.options))
  };
}

async function readRoom(store: Store, code: string) {
  const room = roomFromHash(code, await store.hgetall(keys.room(code)));
  return room && room.expiresAt > nowSeconds() ? room : null;
}

async function readPlayers(store: Store, code: string): Promise<PrivatePlayer[]> {
  return Object.values(await store.hgetall(keys.players(code))).map(parsePlayer);
}

function publicPlayer(player: PrivatePlayer, isHost: boolean, isMe: boolean) {
  return { playerId: player.id, nickname: player.nickname, color: player.color, score: player.score, joinedAt: player.joinedAt, isHost, isMe };
}

async function touchPlayer(store: Store, room: RoomRecord, player: PrivatePlayer) {
  player.lastSeen = Date.now();
  await store.hset(keys.players(room.code), { [player.id]: JSON.stringify(player) });
  const players = await readPlayers(store, room.code);
  const active = players.filter((candidate) => Date.now() - candidate.lastSeen < 45_000).sort((a, b) => a.joinedAt - b.joinedAt);
  if (room.hostId !== player.id && !active.some((candidate) => candidate.id === room.hostId) && active[0]) {
    room.hostId = active[0].id;
    await store.hset(keys.room(room.code), { hostId: room.hostId });
    await publishRoom(room.code, "players", { count: active.length });
  }
  await expireAll(store, room.code, room.expiresAt);
}

export async function createRoom(nickname: string, optionsInput: unknown) {
  const store = getStore();
  const options = roomOptionsSchema.parse(optionsInput ?? {});
  const timestamp = nowSeconds();
  const expiresAt = timestamp + roomTtl();
  const credentials = newCredentials();
  const { secret, ...storedCredentials } = credentials;
  let code = "";
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = makeRoomCode();
    if (await store.setnx(keys.claim(candidate), "1")) {
      await store.expireat(keys.claim(candidate), expiresAt);
      code = candidate;
      break;
    }
  }
  if (!code) throw new Error("room_code_unavailable");
  const room: RoomRecord = { code, phase: "LOBBY", qIndex: 0, phaseEndsAt: null, expiresAt, hostId: credentials.id, totalQuestions: 0, startedAt: null, options };
  const player: PrivatePlayer = {
    ...storedCredentials,
    nickname,
    alias: createAlias(new Set()),
    color: createColor(new Set()),
    score: 0,
    joinedAt: Date.now(),
    lastSeen: Date.now(),
    stats: newPlayerStats(),
    noRoast: false,
    caught: false
  };
  const roomFields = { phase: room.phase, qIndex: "0", phaseEndsAt: "", expiresAt: String(expiresAt), hostId: room.hostId, totalQuestions: "0", startedAt: "", options: JSON.stringify(options) };
  await store.hset(keys.room(code), roomFields);
  await store.hset(keys.players(code), { [player.id]: JSON.stringify(player) });
  await expireAll(store, code, expiresAt);
  return { code, credentials: { playerId: player.id, playerSecret: secret }, room };
}

export async function joinRoom(code: string, nickname: string) {
  const store = getStore();
  const room = await readRoom(store, code);
  if (!room) return { error: "room_gone" as const };
  if (room.phase !== "LOBBY" && room.phase !== "BOARD") return { error: "game_in_progress" as const };
  if (!isKindText(nickname, room.options.kindMode)) return { error: "kind_mode" as const };
  const players = await readPlayers(store, code);
  if (players.length >= 30) return { error: "room_full" as const };
  if (players.some((player) => player.nickname.toLocaleLowerCase() === nickname.toLocaleLowerCase())) return { error: "nickname_taken" as const };
  const credential = newCredentials();
  const { secret, ...storedCredential } = credential;
  const player: PrivatePlayer = {
    ...storedCredential,
    nickname,
    alias: createAlias(new Set(players.map((candidate) => candidate.alias))),
    color: createColor(new Set(players.map((candidate) => candidate.color))),
    score: 0,
    joinedAt: Date.now(),
    lastSeen: Date.now(),
    stats: newPlayerStats(),
    noRoast: false,
    caught: false
  };
  await store.hset(keys.players(code), { [player.id]: JSON.stringify(player) });
  await expireAll(store, code, room.expiresAt);
  return { code, count: players.length + 1, credentials: { playerId: player.id, playerSecret: secret } };
}

function parseQuestion(raw: string): Question { return JSON.parse(raw) as Question; }
function parseSubmission(raw: string): StoredSubmission { return JSON.parse(raw) as StoredSubmission; }

async function currentQuestion(store: Store, room: RoomRecord): Promise<Question | null> {
  if (room.qIndex < 0 || room.totalQuestions <= room.qIndex) return null;
  const [qid] = await store.lrange(keys.order(room.code), room.qIndex, room.qIndex);
  if (!qid) return null;
  const raw = await store.hget(keys.questions(room.code), qid);
  return raw ? parseQuestion(raw) : null;
}

function revealFrom(answers: Record<string, string>, guesses: Record<string, string>, players: PrivatePlayer[], question: Question) {
  const answerEntries = Object.entries(answers).map(([playerId, raw]) => ({ playerId, submission: parseSubmission(raw) }));
  const guessEntries = Object.entries(guesses).map(([playerId, raw]) => ({ playerId, submission: parseSubmission(raw) }));
  const values = answerEntries.map(({ submission }) => submission.value);
  const target = question.type === "SLIDER" ? average(values) : majority(values)?.values ?? [];
  const scoreById = new Map<string, number>();
  const correctness = new Map<string, boolean>();
  for (const { playerId, submission } of guessEntries) {
    const result = scoreGuess(question.type, submission.value, values);
    let points = result.score;
    const duration = 15_000;
    if (submission.ms <= duration / 2) points += 20;
    scoreById.set(playerId, points);
    correctness.set(playerId, result.correct);
  }
  return {
    target: typeof target === "number" ? Math.round(target) : target,
    answerCount: answerEntries.length,
    distribution: Object.fromEntries([...new Set(values.map((value) => JSON.stringify(value)))].map((encoded) => [JSON.parse(encoded) as string | number | boolean, values.filter((value) => JSON.stringify(value) === encoded).length])),
    answers: answerEntries.map(({ playerId, submission }) => ({ alias: players.find((candidate) => candidate.id === playerId)?.alias ?? "Guest", value: submission.value })),
    guesses: players.map((player) => ({ alias: player.alias, answered: guesses[player.id] !== undefined, correct: correctness.get(player.id) ?? false, points: scoreById.get(player.id) ?? 0 })),
    scoreById,
    correctness,
  };
}

async function makeStateView(store: Store, room: RoomRecord, player: PrivatePlayer) {
  await touchPlayer(store, room, player);
  const players = await readPlayers(store, room.code);
  const questionList = Object.values(await store.hgetall(keys.questions(room.code))).map(parseQuestion);
  const question = await currentQuestion(store, room);
  const qid = question?.id;
  const answers = qid ? await store.hgetall(keys.answers(room.code, qid)) : {};
  const guesses = qid ? await store.hgetall(keys.guesses(room.code, qid)) : {};
  const activePlayers = players.filter((candidate) => Date.now() - candidate.lastSeen < 45_000).length;
  const view: Record<string, unknown> = {
    code: room.code,
    phase: room.phase,
    qIndex: room.qIndex,
    totalQuestions: room.totalQuestions,
    phaseEndsAt: room.phaseEndsAt,
    expiresAt: room.expiresAt,
    serverNow: Date.now(),
    host: room.hostId === player.id,
    noRoast: player.noRoast,
    players: players.map((candidate) => publicPlayer(candidate, room.hostId === candidate.id, candidate.id === player.id)),
    aliases: players.map((candidate) => ({ alias: candidate.alias, color: candidate.color })),
    activePlayers,
    options: room.options,
    questions: room.phase === "LOBBY" || room.phase === "BOARD" ? questionList : undefined,
    question: question ? { id: question.id, text: question.text, type: question.type, options: question.options, unit: question.unit } : undefined,
    counts: { answered: Object.keys(answers).length, guessed: Object.keys(guesses).length },
    submitted: qid ? Boolean((room.phase === "ANSWER" ? answers : guesses)[player.id]) : false,
    myValue: qid && room.phase === "GUESS" ? parseSubmission(answers[player.id] ?? "null")?.value ?? null : undefined
  };
  if (question && ["REVEAL", "BOARD", "ENDED"].includes(room.phase)) {
    const reveal = revealFrom(answers, guesses, players, question);
    view.reveal = { target: reveal.target, answerCount: reveal.answerCount, distribution: reveal.distribution, answers: reveal.answers, guesses: reveal.guesses };
  }
  if (room.phase === "ENDED") {
    const candidates = players.map((candidate) => ({ id: candidate.id, nickname: candidate.nickname, score: candidate.score, correct: candidate.stats.correctGuesses, guesses: candidate.stats.totalGuesses, minority: candidate.stats.minorityCount, majority: candidate.stats.majorityCount, avgDistance: candidate.stats.avgDistanceFromGroup, survived: candidate.stats.survived, bestTellMs: candidate.stats.bestTellMs, accusationsCorrect: candidate.stats.accusationsCorrect, accusationsWrong: candidate.stats.accusationsWrong }));
    const awards = computeAwards(candidates);
    view.awards = Object.fromEntries(Object.entries(awards).map(([name, winner]) => [name, winner ? { nickname: winner.nickname } : null]));
    view.chemistryScore = chemistryScore(players.reduce((sum, candidate) => sum + candidate.stats.correctGuesses, 0), players.reduce((sum, candidate) => sum + candidate.stats.totalGuesses, 0));
  }
  await expireAll(store, room.code, room.expiresAt);
  return view;
}

export async function getState(request: Request, code: string) {
  const authorized = await authorize(request, code);
  if (!authorized) {
    const room = await readRoom(getStore(), code);
    return { error: room ? "unauthorized" as const : "room_gone" as const };
  }
  return { state: await makeStateView(getStore(), authorized.room, authorized.player) };
}

export async function addQuestion(request: Request, code: string, input: unknown) {
  const parsed = questionSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid_question" as const };
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player } = authorized;
  if (!["LOBBY", "BOARD"].includes(room.phase)) return { error: "wrong_phase" as const };
  const text = parsed.data.text;
  if (!isKindText(text, room.options.kindMode)) return { error: "kind_mode" as const };
  const store = getStore();
  const count = Number(await store.hget(keys.questionCount(code), player.id) ?? "0");
  if (count >= 3) return { error: "question_limit" as const };
  const contributions = Object.values(await store.hgetall(keys.questionCount(code))).reduce((sum, value) => sum + Number(value), 0);
  if (contributions >= 30) return { error: "question_limit" as const };
  const question: Question = { ...parsed.data, id: nanoid(10) };
  await store.hset(keys.questions(code), { [question.id]: JSON.stringify(question) });
  await store.hset(keys.questionCount(code), { [player.id]: String(count + 1) });
  await expireAll(store, code, room.expiresAt);
  return { question: { id: question.id, text: question.text, type: question.type, options: question.options, unit: question.unit }, remaining: 2 - count };
}

export async function deleteQuestion(request: Request, code: string, qid: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  if (authorized.room.hostId !== authorized.player.id) return { error: "forbidden" as const };
  if (!["LOBBY", "BOARD"].includes(authorized.room.phase)) return { error: "wrong_phase" as const };
  const store = getStore();
  await store.hdel(keys.questions(code), qid);
  await expireAll(store, code, authorized.room.expiresAt);
  return { ok: true };
}

function shuffle<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export async function startRoom(request: Request, code: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player } = authorized;
  if (room.hostId !== player.id) return { error: "forbidden" as const };
  if (room.phase !== "LOBBY") return { error: "wrong_phase" as const };
  const store = getStore();
  const players = await readPlayers(store, code);
  if (players.length < 3) return { error: "need_more_players" as const };
  const contributed = Object.values(await store.hgetall(keys.questions(code))).map(parseQuestion);
  const wanted = questionCount(room.options.targetMinutes, players.length);
  const packQuestions = shuffle(room.options.packs.flatMap((name) => loadPack(name)));
  const selected = [...shuffle(contributed), ...packQuestions].slice(0, Math.min(wanted, contributed.length + packQuestions.length));
  const questions = selected.map((question) => ({ ...question, id: nanoid(10) }));
  const order = questions;
  for (const question of questions) await store.hset(keys.questions(code), { [question.id]: JSON.stringify(question) });
  await store.rpush(keys.order(code), ...order.map((question) => question.id));
  await store.ltrim(keys.order(code), 0, order.length - 1);
  const duration = phaseDurationSeconds("ANSWER", players.length);
  const phaseEndsAt = Date.now() + duration * 1000;
  await store.hset(keys.room(code), { phase: "ANSWER", qIndex: "0", totalQuestions: String(order.length), startedAt: String(Date.now()), phaseEndsAt: String(phaseEndsAt) });
  await expireAll(store, code, room.expiresAt);
  return { ok: true, phase: "ANSWER", totalQuestions: order.length, phaseEndsAt };
}

function validateValue(question: Question, value: AnswerValue) {
  if (question.type === "YES_NO") return typeof value === "boolean";
  if (question.type === "A_B") return typeof value === "string" && question.options?.includes(value) === true;
  return typeof value === "number" && value >= 0 && value <= 100;
}

export async function submitAnswer(request: Request, code: string, input: unknown, kind: "answer" | "guess") {
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid_submission" as const };
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player } = authorized;
  const expectedPhase = kind === "answer" ? "ANSWER" : "GUESS";
  if (room.phase !== expectedPhase) return { error: "wrong_phase" as const };
  const store = getStore();
  const question = await currentQuestion(store, room);
  if (!question || question.id !== parsed.data.qid || !validateValue(question, parsed.data.value)) return { error: "invalid_submission" as const };
  const elapsed = Math.max(0, room.phaseEndsAt ? Date.now() - (room.phaseEndsAt - phaseDurationSeconds(room.phase, 30) * 1000) : 0);
  const key = kind === "answer" ? keys.answers(code, question.id) : keys.guesses(code, question.id);
  const accepted = await store.hsetnx(key, player.id, JSON.stringify({ value: parsed.data.value, ms: elapsed }));
  if (!accepted) return { error: "already_submitted" as const };
  const submissions = await store.hgetall(key);
  await expireAll(store, code, room.expiresAt);
  return { ok: true, submitted: true, count: Object.keys(submissions).length };
}

async function applyReveal(store: Store, room: RoomRecord, question: Question) {
  const players = await readPlayers(store, room.code);
  const answers = await store.hgetall(keys.answers(room.code, question.id));
  const guesses = await store.hgetall(keys.guesses(room.code, question.id));
  const result = revealFrom(answers, guesses, players, question);
  const values = Object.values(answers).map((raw) => parseSubmission(raw).value);
  const distribution = majority(values);
  const maxCount = distribution ? Math.max(...Object.values(values.reduce<Record<string, number>>((acc, value) => { const key = JSON.stringify(value); acc[key] = (acc[key] ?? 0) + 1; return acc; }, {}))) : 0;
  const sliderAverage = question.type === "SLIDER" ? average(values) : null;
  for (const player of players) {
    const hasAnswer = answers[player.id] !== undefined;
    if (hasAnswer && question.type !== "SLIDER") {
      const mine = parseSubmission(answers[player.id]).value;
      const sideCount = values.filter((value) => JSON.stringify(value) === JSON.stringify(mine)).length;
      if (sideCount === maxCount) player.stats.majorityCount += 1;
      else player.stats.minorityCount += 1;
    }
    if (hasAnswer && question.type === "SLIDER" && sliderAverage !== null) {
      const mine = parseSubmission(answers[player.id]).value;
      if (typeof mine === "number") {
        const oldCount = player.stats.sliderCount;
        player.stats.avgDistanceFromGroup = ((player.stats.avgDistanceFromGroup * oldCount) + Math.abs(mine - sliderAverage)) / (oldCount + 1);
        player.stats.sliderCount += 1;
      }
    }
    const guess = result.scoreById.get(player.id);
    if (guess !== undefined) {
      player.score += guess;
      player.stats.totalGuesses += 1;
      if (result.correctness.get(player.id)) player.stats.correctGuesses += 1;
    }
    await store.hset(keys.players(room.code), { [player.id]: JSON.stringify(player) });
  }
}

export async function advanceRoom(request: Request, code: string, input: unknown) {
  const parsed = advanceSchema.safeParse(input);
  if (!parsed.success) return { error: "invalid_request" as const };
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room: initialRoom, player } = authorized;
  if (parsed.data.expectedPhase !== initialRoom.phase || parsed.data.expectedQIndex !== initialRoom.qIndex) return { stale: true, phase: initialRoom.phase, qIndex: initialRoom.qIndex };
  if (parsed.data.force && initialRoom.hostId !== player.id) return { error: "forbidden" as const };
  const store = getStore();
  const lockKey = keys.lock(code, initialRoom.qIndex, initialRoom.phase);
  if (!await store.setnx(lockKey, String(Date.now()))) {
    const current = await readRoom(store, code);
    return { stale: true, phase: current?.phase ?? initialRoom.phase, qIndex: current?.qIndex ?? initialRoom.qIndex };
  }
  await store.expireat(lockKey, nowSeconds() + 10);
  const room = await readRoom(store, code);
  if (!room || room.phase !== parsed.data.expectedPhase || room.qIndex !== parsed.data.expectedQIndex) return { stale: true, phase: room?.phase, qIndex: room?.qIndex };
  const players = await readPlayers(store, code);
  const active = players.filter((candidate) => Date.now() - candidate.lastSeen < 45_000);
  const question = await currentQuestion(store, room);
  if (!question) return { error: "question_missing" as const };
  const sourceKey = room.phase === "ANSWER" ? keys.answers(code, question.id) : keys.guesses(code, question.id);
  const submittedCount = Object.keys(await store.hgetall(sourceKey)).length;
  const canAdvance = parsed.data.force || (room.phaseEndsAt !== null && Date.now() >= room.phaseEndsAt) || shouldAdvanceEarly(room.phase, submittedCount, active.length);
  if (!canAdvance) return { error: "phase_not_finished" as const };
  if (room.phase === "GUESS") await applyReveal(store, room, question);
  const next = nextPhase(room.phase, room.qIndex, room.totalQuestions);
  const nextEndsAt = next.phase === "ENDED" ? null : Date.now() + phaseDurationSeconds(next.phase, active.length) * 1000;
  await store.hset(keys.room(code), { phase: next.phase, qIndex: String(next.qIndex), phaseEndsAt: nextEndsAt ? String(nextEndsAt) : "" });
  await expireAll(store, code, room.expiresAt);
  await store.expireat(lockKey, nowSeconds() + 10);
  return { ok: true, phase: next.phase, qIndex: next.qIndex, phaseEndsAt: nextEndsAt };
}

export async function rematchRoom(request: Request, code: string) {
  const authorized = await authorize(request, code);
  if (!authorized) return { error: "unauthorized" as const };
  const { room, player } = authorized;
  if (room.hostId !== player.id) return { error: "forbidden" as const };
  if (room.phase !== "ENDED") return { error: "wrong_phase" as const };
  const store = getStore();
  const players = await readPlayers(store, code);
  if (room.expiresAt - nowSeconds() < Math.ceil(estimateRoundSeconds(players.length) * 5)) return { error: "not_enough_time" as const };
  const pool = shuffle(room.options.packs.flatMap((name) => loadPack(name)));
  const nextQuestions = pool.slice(0, 5).map((question) => ({ ...question, id: nanoid(10) }));
  if (nextQuestions.length < 5) return { error: "question_pool_small" as const };
  for (const question of nextQuestions) await store.hset(keys.questions(code), { [question.id]: JSON.stringify(question) });
  await store.rpush(keys.order(code), ...nextQuestions.map((question) => question.id));
  const qIndex = room.totalQuestions;
  const totalQuestions = room.totalQuestions + nextQuestions.length;
  const phaseEndsAt = Date.now() + phaseDurationSeconds("ANSWER", players.length) * 1000;
  await store.hset(keys.room(code), { phase: "ANSWER", qIndex: String(qIndex), totalQuestions: String(totalQuestions), phaseEndsAt: String(phaseEndsAt) });
  await expireAll(store, code, room.expiresAt);
  return { ok: true, phase: "ANSWER", qIndex, totalQuestions, phaseEndsAt };
}

export async function getAuthorized(request: Request, code: string) { return authorize(request, code); }
