import {
  userSchema,
  type AdvancedFilter,
  type RecentItemReference,
} from "@thecaringplace/open-pantry-contracts";
import { type Kysely, type Updateable } from "kysely";
import type { Pool } from "pg";
import type { PersistenceDatabase } from "../index.js";
import { advancedFilterCondition, searchPattern } from "../query-helpers.js";
import { jsonb } from "../sql.js";

type Database = Kysely<PersistenceDatabase>;
const userFilterFields = new Set(
  Object.keys(userSchema.shape).filter((field) => field !== "recentItems"),
);

export class UserRepository {
  constructor(
    private readonly db: Database,
    private readonly pool: Pool,
  ) {}

  hasAny() {
    return this.db.selectFrom("user").select("id").executeTakeFirst();
  }
  getById(id: string) {
    return this.db.selectFrom("user").selectAll().where("id", "=", id).executeTakeFirst();
  }
  clearExpiredBan(userId: string) {
    return this.pool.query(
      `update "user" set banned = false, "banReason" = null, "banExpires" = null, "updatedAt" = now()
       where id = $1 and banned = true and "banExpires" <= now()`,
      [userId],
    );
  }
  async getAccount(userId: string) {
    const result = await this.pool.query<{
      role: string | null;
      colorMode: "system" | "light" | "dark" | null;
      emailVerified: boolean;
      status: string | null;
    }>('SELECT role, "colorMode", "emailVerified", status FROM "user" WHERE id = $1', [userId]);
    return result.rows[0];
  }
  findDuplicateEmail(email: string, exceptId?: string) {
    let query = this.db.selectFrom("user").select("id").where("email", "ilike", email);
    if (exceptId !== undefined) {
      query = query.where("id", "<>", exceptId);
    }
    return query.executeTakeFirst();
  }
  list(options: {
    cursor?: string | null | undefined;
    search?: string | null | undefined;
    pageSize: number;
    filters?: AdvancedFilter[] | null | undefined;
  }) {
    let query = this.db
      .selectFrom("user")
      .selectAll()
      .orderBy("id")
      .limit(options.pageSize + 1);
    if (options.cursor) {
      query = query.where("id", ">", options.cursor);
    }
    if (options.search) {
      const pattern = searchPattern(options.search);
      query = query.where((eb) =>
        eb.or([eb("email", "ilike", pattern), eb("name", "ilike", pattern)]),
      );
    }
    for (const filter of options.filters ?? []) {
      query = query.where(advancedFilterCondition("user", filter, userFilterFields));
    }
    return query.execute();
  }
  listNames(ids: string[]) {
    return this.db.selectFrom("user").select(["id", "name"]).where("id", "in", ids).execute();
  }
  update(id: string, patch: Updateable<PersistenceDatabase["user"]>) {
    return userUpdateQuery(this.db, id, patch).executeTakeFirst();
  }
  updateOrThrow(id: string, patch: Updateable<PersistenceDatabase["user"]>) {
    return userUpdateQuery(this.db, id, patch).executeTakeFirstOrThrow();
  }
  getRecentItems(id: string) {
    return this.db.selectFrom("user").select("recentItems").where("id", "=", id).executeTakeFirst();
  }
  async recordRecentItem(userId: string, item: RecentItemReference, limit: number) {
    return this.db.transaction().execute(async (transaction) => {
      const user = await transaction
        .selectFrom("user")
        .select("recentItems")
        .where("id", "=", userId)
        .forUpdate()
        .executeTakeFirst();
      if (!user) {
        return null;
      }
      const nextItems = [
        item,
        ...user.recentItems.filter(
          (recent) =>
            recent.type !== item.type ||
            (item.type === "page" ? recent.link !== item.link : recent.id !== item.id),
        ),
      ].slice(0, limit);
      await transaction
        .updateTable("user")
        .set({ recentItems: jsonb(nextItems) })
        .where("id", "=", userId)
        .execute();
      return nextItems;
    });
  }
  async ban(
    userId: string,
    reason: string | null,
    expiresAt: string | null,
    actorId: string,
    now: string,
  ) {
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const result = await connection.query(
        `UPDATE "user" SET banned = TRUE, "banReason" = $2, "banExpires" = $3,
          "updatedBy" = $4, "updatedAt" = $5 WHERE id = $1 RETURNING id`,
        [userId, reason, expiresAt, actorId, now],
      );
      if (result.rowCount === 0) {
        await connection.query("ROLLBACK");
        return false;
      }
      await connection.query('DELETE FROM "session" WHERE "userId" = $1', [userId]);
      await connection.query("COMMIT");
      return true;
    } catch (error) {
      await connection.query("ROLLBACK");
      throw error;
    } finally {
      connection.release();
    }
  }
  deleteMany(userIds: string[]) {
    return this.db.deleteFrom("user").where("id", "in", userIds).returning("id").execute();
  }
}

function userUpdateQuery(db: Database, id: string, patch: Updateable<PersistenceDatabase["user"]>) {
  const query = db.updateTable("user").where("id", "=", id).returningAll();
  return "recentItems" in patch
    ? query.set({ ...patch, recentItems: jsonb(patch.recentItems) })
    : query.set(patch);
}
