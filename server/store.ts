import { openDatabase, type Database } from "./db.js";
import { publicUser, limitKey, withStreak, validLifetimeIds, type Store, type UserRow, type NewUser, type SolveInput, type SolveRecord, type LifetimeTotal } from "./store-core.js";
import { SupabaseStore } from "./store-cloud.js";
import type { Stats, User, Level, Leaderboard, RankingEntry } from "../shared/types.js";
export * from "./store-cloud.js";
export class SqliteStore implements Store {
  readonly db: Database;
  constructor(path: string) {
    this.db = openDatabase(path);
  }
  async userByKey(key: string): Promise<UserRow | null> {
    return (
      (this.db
        .prepare("SELECT * FROM users WHERE username_key = ?")
        .get(key) as unknown as UserRow) || null
    );
  }
  async createUser(input: NewUser): Promise<UserRow | null> {
    const row = this.db
      .prepare(
        "INSERT INTO users(username,username_key,password_hash,password_salt,created_at) VALUES (?,?,?,?,?) ON CONFLICT(username_key) DO NOTHING RETURNING *",
      )
      .get(input.username, input.key, input.hash, input.salt, input.createdAt);
    return (row as unknown as UserRow) || null;
  }
  async sessionUser(tokenHash: string, nowMs: number): Promise<User | null> {
    const row = this.db
      .prepare(
        "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
      )
      .get(tokenHash, nowMs) as unknown as UserRow | undefined;
    return row ? publicUser(row) : null;
  }
  async createSession(
    tokenHash: string,
    userId: number,
    expiresAt: number,
    nowMs: number,
  ) {
    this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(nowMs);
    this.db
      .prepare(
        "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)",
      )
      .run(tokenHash, userId, expiresAt);
  }
  async deleteSession(tokenHash: string) {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  }
  async deleteUser(userId: number) {
    // Foreign keys remove every session and solve in the same atomic statement.
    this.db.prepare("DELETE FROM users WHERE id = ?").run(userId);
  }
  async consumeLimit(
    key: string,
    maximum: number,
    nowMs: number,
  ): Promise<boolean> {
    this.db
      .prepare("DELETE FROM auth_attempts WHERE expires_at <= ?")
      .run(nowMs);
    const row = this.db
      .prepare(
        `INSERT INTO auth_attempts(key,count,expires_at) VALUES (?,1,?)
      ON CONFLICT(key) DO UPDATE SET count = count + 1 WHERE count < ? RETURNING count`,
      )
      .get(limitKey(key), nowMs + 15 * 60 * 1000, maximum);
    return !!row;
  }
  async clearLimit(key: string) {
    this.db
      .prepare("DELETE FROM auth_attempts WHERE key = ?")
      .run(limitKey(key));
  }
  async recordSolve(input: SolveInput): Promise<SolveRecord> {
    if (!input.correct)
      return {
        pointsEarned: 0,
        alreadySolved: !!this.db
          .prepare("SELECT 1 FROM solves WHERE user_id = ? AND problem_id = ?")
          .get(input.userId, input.problemId),
      };
    const row = this.db
      .prepare(
        "INSERT INTO solves(user_id,problem_id,level,points,solved_at,solved_date) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,problem_id) DO NOTHING RETURNING points",
      )
      .get(
        input.userId,
        input.problemId,
        input.level,
        input.points,
        input.solvedAt,
        input.date,
      );
    return { pointsEarned: row ? Number(row.points) : 0, alreadySolved: !row };
  }
  async lifetimeTotals(userIds: number[]): Promise<LifetimeTotal[]> {
    if (!validLifetimeIds(userIds)) throw new Error("Invalid lifetime source IDs.");
    const get = this.db.prepare(
      "SELECT total_points,deleted FROM lifetime_totals WHERE user_id=?",
    );
    return userIds.map((userId) => {
      const row = get.get(userId);
      return {
        userId,
        totalPoints: row ? Number(row.total_points) : 0,
        known: !!row,
        deleted: row ? row.deleted === 1 : true,
      };
    });
  }
  async stats(
    userId: number,
    weekStart: string,
    today: string,
  ): Promise<Stats> {
    const aggregate = this.db
      .prepare(
        "SELECT COALESCE(SUM(points),0) AS totalPoints, COALESCE(SUM(CASE WHEN solved_date >= ? THEN points ELSE 0 END),0) AS weeklyPoints, COUNT(*) AS solvedCount FROM solves WHERE user_id = ?",
      )
      .get(weekStart, userId) as unknown as Pick<
      Stats,
      "totalPoints" | "weeklyPoints" | "solvedCount"
    >;
    const activity = this.db
      .prepare(
        "SELECT solved_date AS date, COUNT(*) AS count, SUM(points) AS points FROM solves WHERE user_id = ? GROUP BY solved_date ORDER BY solved_date",
      )
      .all(userId) as unknown as Stats["activity"];
    const solvedIds = this.db
      .prepare(
        "SELECT problem_id FROM solves WHERE user_id = ? ORDER BY solved_at DESC",
      )
      .all(userId)
      .map((row) => String(row.problem_id));
    const levelCounts = { basic: 0, applied: 0, advanced: 0 };
    for (const row of this.db
      .prepare(
        "SELECT level,COUNT(*) AS count FROM solves WHERE user_id = ? GROUP BY level",
      )
      .all(userId))
      levelCounts[row.level as Level] = Number(row.count);
    return withStreak(
      { ...aggregate, activity, solvedIds, levelCounts, streak: 0 },
      today,
    );
  }
  async rankings(
    userId: number | null,
    period: "all" | "week",
    weekStart: string,
  ): Promise<Leaderboard> {
    const query = `WITH totals AS (
      SELECT u.id, u.username, COALESCE(SUM(s.points),0) AS points FROM users u
      LEFT JOIN solves s ON s.user_id = u.id ${period === "week" ? "AND s.solved_date >= ?" : ""} GROUP BY u.id
    ), ranked AS (SELECT *, RANK() OVER (ORDER BY points DESC) AS rank FROM totals)
    SELECT id, username, points, rank FROM ranked`;
    const parameters = period === "week" ? [weekStart] : [];
    const rows = this.db
      .prepare(
        `${query} ORDER BY points DESC, username COLLATE NOCASE, id LIMIT 25`,
      )
      .all(...parameters);
    const view = (row: Record<string, unknown>): RankingEntry => ({
      rank: Number(row.rank),
      username: String(row.username),
      points: Number(row.points),
      isYou: row.id === userId,
    });
    const own = userId
      ? this.db.prepare(`${query} WHERE id = ?`).get(...parameters, userId)
      : null;
    const totalUsers = Number(
      this.db.prepare("SELECT COUNT(*) AS count FROM users").get()?.count || 0,
    );
    return {
      entries: rows.map(view),
      me: own ? view(own) : null,
      totalUsers,
      period,
      weekStart,
    };
  }
}

export function configuredStore(databasePath?: string): Store {
  // An explicit database path is used by local tests, even if cloud variables exist.
  if (databasePath !== undefined) return new SqliteStore(databasePath);
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const storeKey = process.env.CALCULUS_STORE_KEY;
  if (url && publishableKey && storeKey)
    return new SupabaseStore({ url, publishableKey, storeKey });
  if (process.env.VERCEL || url || publishableKey || storeKey)
    throw new Error(
      "Configure SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and CALCULUS_STORE_KEY. Cloud storage is required on Vercel.",
    );
  return new SqliteStore(
    process.env.DATABASE_PATH || "data/daily-calculus.sqlite",
  );
}
