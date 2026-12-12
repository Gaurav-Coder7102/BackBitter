import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { keys } from "../keys";
import type { Player, RoomRecord } from "../types";
import { getStore } from "../store";

export interface PrivatePlayer extends Player { stats: PlayerStats; noRoast: boolean; caught: boolean }
export interface PlayerStats { correctGuesses: number; totalGuesses: number; minorityCount: number; majorityCount: number; avgDistanceFromGroup: number; sliderCount: number; accusationsCorrect: number; accusationsWrong: number; survived: number; bestTellMs: number | null }
export function newPlayerStats(): PlayerStats { return { correctGuesses: 0, totalGuesses: 0, minorityCount: 0, majorityCount: 0, avgDistanceFromGroup: 0, sliderCount: 0, accusationsCorrect: 0, accusationsWrong: 0, survived: 0, bestTellMs: null }; }
export function newCredentials() { const id = randomBytes(12).toString("base64url"); const secret = randomBytes(32).toString("base64url"); return { id, secret, secretHash: createHash("sha256").update(secret).digest("hex") }; }
function safeEqual(left: string, right: string) { const a = Buffer.from(left); const b = Buffer.from(right); return a.length === b.length && timingSafeEqual(a, b); }
export function parsePlayer(raw: string): PrivatePlayer { return JSON.parse(raw) as PrivatePlayer; }
export async function authorize(request: Request, code: string): Promise<{ room: RoomRecord; player: PrivatePlayer } | null> {
  const id = request.headers.get("x-player-id");
  const secret = request.headers.get("x-player-secret");
  if (!id || !secret) return null;
  const store = getStore();
  const [roomData, rawPlayer] = await Promise.all([store.hgetall(keys.room(code)), store.hget(keys.players(code), id)]);
  if (!rawPlayer || Object.keys(roomData).length === 0) return null;
  const player = parsePlayer(rawPlayer);
  const submittedHash = createHash("sha256").update(secret).digest("hex");
  if (!safeEqual(submittedHash, player.secretHash)) return null;
  const room = { ...roomData, qIndex: Number(roomData.qIndex), phaseEndsAt: roomData.phaseEndsAt ? Number(roomData.phaseEndsAt) : null, expiresAt: Number(roomData.expiresAt), totalQuestions: Number(roomData.totalQuestions), startedAt: roomData.startedAt ? Number(roomData.startedAt) : null, options: JSON.parse(roomData.options) } as RoomRecord;
  if (room.expiresAt <= Math.floor(Date.now() / 1000)) return null;
  return { room, player };
}
export function unauthorized() { return Response.json({ error: "unauthorized" }, { status: 401 }); }
