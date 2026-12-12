export type { Phase, QuestionType, RoomOptions, CreateRoomInput, JoinRoomInput, QuestionInput, AnswerValue } from "./schemas";

export interface Player {
  id: string;
  nickname: string;
  alias: string;
  color: string;
  secretHash: string;
  score: number;
  joinedAt: number;
  lastSeen: number;
}

export interface Question {
  id: string;
  text: string;
  type: "YES_NO" | "A_B" | "SLIDER";
  options?: [string, string];
  unit?: string;
}

export interface RoomRecord {
  code: string;
  phase: import("./schemas").Phase;
  qIndex: number;
  phaseEndsAt: number | null;
  expiresAt: number;
  hostId: string;
  totalQuestions: number;
  startedAt: number | null;
  options: import("./schemas").RoomOptions;
}

export interface StoredSubmission { value: import("./schemas").AnswerValue; ms: number }
