import { createHash } from "node:crypto";
import type { Database } from "./db.js";
import { addDays } from "../shared/date.js";
import type {
  Stats,
  User,
  Level,
  Leaderboard,
  RankingEntry,
  ScoringStatus,
} from "../shared/types.js";

export interface UserRow {
  id: number;
  username: string;
  created_at: string;
  password_hash: string;
  password_salt: string;
}
export interface NewUser {
  username: string;
  key: string;
  hash: string;
  salt: string;
  createdAt: string;
}
export interface SolveInput {
  userId: number;
  problemId: string;
  level: Level;
  points: number;
  solvedAt: string;
  date: string;
  correct: boolean;
  contentFingerprint?: string;
  awardEligible?: boolean;
}
export interface SolveRecord {
  pointsEarned: number;
  alreadySolved: boolean;
  scoring: ScoringStatus;
  awardBlocked: boolean;
  awardPaused: boolean;
  awardWrongDayBlocked: boolean;
  awardPending: boolean;
  awardDuplicate: boolean;
  awardUnavailable: boolean;
  awardAttemptedToday: boolean;
  scoringFrozenAt: string | null;
}
export interface ScoringControl {
  scoringPaused: boolean;
  scoringFrozenAt: string | null;
}
export interface LifetimeTotal {
  userId: number;
  totalPoints: number;
  known: boolean;
  deleted: boolean;
}
export const MAX_SOURCE_POINTS = 1_000_000_000;
export function validLifetimeIds(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= 100 &&
    value.every((id) => Number.isInteger(id) && id >= 1 && id <= 2147483647) &&
    new Set(value).size === value.length
  );
}
export interface Store {
  db?: Database;
  userByKey(key: string): Promise<UserRow | null>;
  createUser(input: NewUser): Promise<UserRow | null>;
  sessionUser(tokenHash: string, nowMs: number): Promise<User | null>;
  createSession(
    tokenHash: string,
    userId: number,
    expiresAt: number,
    nowMs: number,
  ): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteUser(userId: number): Promise<void>;
  consumeLimit(key: string, maximum: number, nowMs: number): Promise<boolean>;
  clearLimit(key: string): Promise<void>;
  recordSolve(input: SolveInput): Promise<SolveRecord>;
  scoringControl(): Promise<ScoringControl>;
  lifetimeTotals(userIds: number[]): Promise<LifetimeTotal[]>;
  stats(userId: number, weekStart: string, today: string): Promise<Stats>;
  rankings(
    userId: number | null,
    period: "all" | "week",
    weekStart: string,
  ): Promise<Leaderboard>;
}
export const publicUser = (
  row: Pick<UserRow, "id" | "username" | "created_at">,
): User => ({
  id: Number(row.id),
  username: row.username,
  createdAt: row.created_at,
});
export const limitKey = (key: string) =>
  createHash("sha256").update(key).digest("hex");
export function withStreak(stats: Stats, today: string): Stats {
  const dates = new Set(
    stats.activity.filter((day) => day.count > 0).map((day) => day.date),
  );
  let cursor = dates.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (dates.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return { ...stats, streak };
}
export function scoringStatus(mistakes = 0, correctStreak = 0): ScoringStatus {
  return {
    mistakes,
    correctStreak,
    requiredCorrectStreak: 3,
    locked: mistakes === 2,
  };
}
export function emptyStats(): Stats {
  return {
    totalPoints: 0,
    weeklyPoints: 0,
    solvedCount: 0,
    activity: [],
    solvedIds: [],
    wrongTodayIds: [],
    pendingAwardIds: [],
    attemptedTodayContentIds: [],
    levelCounts: { basic: 0, applied: 0, advanced: 0 },
    streak: 0,
    scoring: scoringStatus(),
    scoringPaused: false,
    scoringFrozenAt: null,
  };
}

