import type {
  AnswerResult,
  ChallengeMode,
  ChallengeResponse,
  ChallengeSubject,
  Level,
  Leaderboard,
  Problem,
  Stats,
  User,
} from "../shared/types";
import type { KgsLinkStatus } from "../shared/kgs-types";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export async function request<T>(
  url: string,
  options?: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const data = await response.json();
  if (!response.ok)
    throw new ApiError(
      data.error || "通信に失敗しました。時間をおいてお試しください。",
      response.status,
    );
  return data as T;
}

async function requestKgs(url: string, options?: RequestInit): Promise<KgsLinkStatus> {
  const value = await request<unknown>(url, options);
  if (!value || typeof value !== "object") throw new ApiError("連携情報を確認できませんでした。", 502);
  const status = value as KgsLinkStatus;
  const isMoney = (amount: unknown, step = 10): amount is number =>
    typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0 && amount <= 10_000_000_000_000 && amount % step === 0;
  const valid = typeof status.linked === "boolean" && status.conversionRate === 10_000 && typeof status.syncPending === "boolean" && (
    status.linked
      ? status.member !== null && typeof status.member === "object" &&
        typeof status.member.id === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(status.member.id) &&
        typeof status.member.name === "string" && Array.from(status.member.name).length > 0 && Array.from(status.member.name).length <= 20 &&
        isMoney(status.balance) && isMoney(status.totalIncome) && isMoney(status.calculusIncome, 10000) &&
        status.balance <= status.totalIncome && (status.totalIncome-status.balance) % 100 === 0
      : status.member === null && status.balance === null && status.totalIncome === null && status.calculusIncome === null
  );
  if (!valid) throw new ApiError("連携情報を確認できませんでした。時間をおいて更新してください。", 502);
  return status;
}
export const api = {
  session: () => request<{ user: User | null }>("/api/session"),
  auth: (mode: "register" | "login", username: string, password: string) =>
    request<{ user: User }>(`/api/auth/${mode}`, {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  authKgs: (attendanceNumber: string, pin: string, cohortCode?: string) =>
    request<{ user: User }>("/api/auth/kgs", {
      method: "POST",
      body: JSON.stringify({ attendanceNumber, pin,...(cohortCode?{cohortCode}:{}) }),
    }),
  logout: () =>
    request<{ success: boolean; accountDeleted: boolean }>("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({ deleteAccount: true }),
    }),
  deleteAccount: () =>
    request<{ success: boolean; accountDeleted: boolean }>("/api/account", {
      method: "DELETE",
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
  problems: (date?: string) =>
    request<{ date: string; problems: Problem[] }>(
      `/api/problems${date ? `?date=${date}` : ""}`,
    ),
  archive: (level?: string) =>
    request<{ problems: Problem[] }>(
      `/api/archive${level ? `?level=${level}` : ""}`,
    ),
  startChallenge: (
    level: Level,
    mode: ChallengeMode,
    subject: ChallengeSubject = "all",
  ) =>
    request<ChallengeResponse>("/api/challenges/start", {
      method: "POST",
      body: JSON.stringify({ level, mode, subject }),
    }),
  nextChallenge: (
    level: Level,
    mode: ChallengeMode,
    runToken?: string,
    subject: ChallengeSubject = "all",
  ) =>
    request<ChallengeResponse>("/api/challenges/next", {
      method: "POST",
      body: JSON.stringify({ level, mode, runToken, subject }),
    }),
  answer: (id: string, choiceIndex: number, runToken?: string) =>
    request<AnswerResult>(`/api/problems/${encodeURIComponent(id)}/answer`, {
      method: "POST",
      body: JSON.stringify({ choiceIndex, runToken }),
    }),
  stats: () => request<Stats>("/api/stats"),
  rankings: (period: "all" | "week") =>
    request<Leaderboard>(`/api/rankings?period=${period}`),
  kgsLink: () => requestKgs("/api/kgs-link"),
  linkKgs: (attendanceNumber: string, pin: string, cohortCode?: string) =>
    requestKgs("/api/kgs-link", {
      method: "POST",
      body: JSON.stringify({ attendanceNumber, pin,...(cohortCode?{cohortCode}:{}) }),
    }),
  syncKgs: () =>
    requestKgs("/api/kgs-link/sync", {
      method: "POST",
      body: JSON.stringify({}),
    }),
};
export const EMPTY_STATS: Stats = {
  totalPoints: 0,
  weeklyPoints: 0,
  solvedCount: 0,
  streak: 0,
  activity: [],
  solvedIds: [],
  levelCounts: { basic: 0, applied: 0, advanced: 0 },
};
