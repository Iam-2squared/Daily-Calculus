import { limitKey, withStreak, validLifetimeIds, MAX_SOURCE_POINTS, type Store, type UserRow, type NewUser, type SolveInput, type SolveRecord, type ScoringControl, type LifetimeTotal } from "./store-core.js";
import type { Stats, User, Leaderboard } from "../shared/types.js";
export * from "./store-core.js";
export interface CloudConfig {
  url: string;
  publishableKey: string;
  storeKey: string;
}
/** Server-only RPC client. The publishable key alone cannot access any stored data. */
export class SupabaseStore implements Store {
  private endpoint: string;
  constructor(
    private config: CloudConfig,
    private request: typeof fetch = (input, init) => globalThis.fetch(input, init),
  ) {
    const url = new URL(config.url);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("SUPABASE_URL must be an HTTPS project URL.");
    if (!config.publishableKey || !/^[a-f0-9]{64}$/.test(config.storeKey))
      throw new Error("Supabase server storage configuration is incomplete.");
    this.endpoint = `${config.url.replace(/\/$/, "")}/rest/v1/rpc/dc_store`;
  }
  private async rpc<T>(
    operation: string,
    payload: Record<string, unknown>,
  ): Promise<T> {
    const response = await this.request(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        apikey: this.config.publishableKey,
      },
      body: JSON.stringify({
        p_key: this.config.storeKey,
        p_operation: operation,
        p_payload: payload,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok)
      throw new Error(`Cloud storage request failed (${response.status}).`);
    return (await response.json()) as T;
  }
  userByKey(key: string) {
    return this.rpc<UserRow | null>("user_by_key", { key });
  }
  createUser(input: NewUser) {
    return this.rpc<UserRow | null>("user_create", { ...input });
  }
  sessionUser(tokenHash: string, nowMs: number) {
    return this.rpc<User | null>("session_get", { tokenHash, nowMs });
  }
  async createSession(
    tokenHash: string,
    userId: number,
    expiresAt: number,
    nowMs: number,
  ) {
    await this.rpc("session_create", { tokenHash, userId, expiresAt, nowMs });
  }
  async deleteSession(tokenHash: string) {
    await this.rpc("session_delete", { tokenHash });
  }
  async deleteUser(userId: number) {
    await this.rpc("user_delete", { userId });
  }
  consumeLimit(key: string, maximum: number, nowMs: number) {
    return this.rpc<boolean>("rate_consume", {
      key: limitKey(key),
      maximum,
      nowMs,
    });
  }
  async clearLimit(key: string) {
    await this.rpc("rate_clear", { key: limitKey(key) });
  }
  recordSolve(input: SolveInput) {
    return this.rpc<SolveRecord>("solve_record", { ...input });
  }
  scoringControl() {
    return this.rpc<ScoringControl>("scoring_control", {});
  }
  async lifetimeTotals(userIds: number[]): Promise<LifetimeTotal[]> {
    if (!validLifetimeIds(userIds))
      throw new Error("Invalid lifetime source IDs.");
    const response = await this.request(
      this.endpoint.replace(/dc_store$/, "dc_lifetime_totals"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          apikey: this.config.publishableKey,
        },
        body: JSON.stringify({
          p_key: this.config.storeKey,
          p_user_ids: userIds,
        }),
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!response.ok)
      throw new Error(`Cloud lifetime request failed (${response.status}).`);
    const result: unknown = await response.json();
    if (
      !Array.isArray(result) ||
      result.length !== userIds.length ||
      result.some(
        (item, index) =>
          !item ||
          typeof item !== "object" ||
          item.userId !== userIds[index] ||
          !Number.isInteger(item.totalPoints) ||
          item.totalPoints < 0 ||
          item.totalPoints > MAX_SOURCE_POINTS ||
          typeof item.known !== "boolean" ||
          typeof item.deleted !== "boolean" ||
          (!item.known && (item.totalPoints !== 0 || !item.deleted)),
      )
    ) {
      throw new Error("Invalid cloud lifetime response.");
    }
    return result as LifetimeTotal[];
  }
  async stats(userId: number, weekStart: string, today: string) {
    return withStreak(
      await this.rpc<Stats>("stats", { userId, weekStart, today }),
      today,
    );
  }
  rankings(userId: number | null, period: "all" | "week", weekStart: string) {
    return this.rpc<Leaderboard>("rankings", { userId, period, weekStart });
  }
}

export function configuredCloudStore(): Store {
 const url=process.env.SUPABASE_URL, publishableKey=process.env.SUPABASE_PUBLISHABLE_KEY, storeKey=process.env.CALCULUS_STORE_KEY;
 if(!url||!publishableKey||!storeKey)throw new Error("Cloud storage configuration is required.");
 return new SupabaseStore({url,publishableKey,storeKey});
}
