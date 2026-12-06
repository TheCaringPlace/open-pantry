import type { Pool } from "pg";

export class PersonalAccessTokenRepository {
  constructor(private readonly pool: Pool) {}

  async list(userId: string) {
    const result = await this.pool.query<{
      id: string;
      name: string;
      createdAt: Date | string;
      expiresAt: Date | string;
      lastUsedAt: Date | string | null;
    }>(
      `select id, name, "createdAt", "expiresAt", "lastUsedAt"
       from "personalAccessTokens"
       where "userId" = $1 and "revokedAt" is null and "expiresAt" > now()
       order by "createdAt" desc`,
      [userId],
    );
    return result.rows;
  }

  async countActive(userId: string) {
    const result = await this.pool.query<{ count: number }>(
      `select count(*)::int as count
       from "personalAccessTokens"
       where "userId" = $1 and "revokedAt" is null and "expiresAt" > now()`,
      [userId],
    );
    return result.rows[0]?.count ?? 0;
  }

  create(token: {
    id: string;
    userId: string;
    name: string;
    tokenHash: string;
    createdAt: string;
    expiresAt: string;
  }) {
    return this.pool.query(
      `insert into "personalAccessTokens"
         (id, "userId", name, "tokenHash", "createdAt", "expiresAt")
       values ($1, $2, $3, $4, $5, $6)`,
      [token.id, token.userId, token.name, token.tokenHash, token.createdAt, token.expiresAt],
    );
  }

  revoke(tokenId: string, userId: string) {
    return this.pool.query(
      `update "personalAccessTokens"
       set "revokedAt" = now()
       where id = $1 and "userId" = $2 and "revokedAt" is null
       returning id`,
      [tokenId, userId],
    );
  }

  async findAccountByTokenHash(tokenHash: string) {
    const result = await this.pool.query<{
      tokenId: string;
      id: string;
      name: string;
      email: string;
      role: string | null;
      colorMode: "system" | "light" | "dark" | null;
      emailVerified: boolean;
      banned: boolean;
      banExpires: string | null;
    }>(
      `select token.id as "tokenId", account.id, account.name, account.email, account.role,
              account."colorMode", account."emailVerified", coalesce(account.banned, false) as banned,
              account."banExpires" as "banExpires"
       from "personalAccessTokens" as token
       inner join "user" as account on account.id = token."userId"
       where token."tokenHash" = $1
         and token."revokedAt" is null
         and token."expiresAt" > now()
         and coalesce(account.status, 'active') = 'active'
         and (coalesce(account.banned, false) = false or
              (account."banExpires" is not null and account."banExpires" <= now()))`,
      [tokenHash],
    );
    return result.rows[0];
  }

  touch(tokenId: string) {
    return this.pool.query(
      `update "personalAccessTokens" set "lastUsedAt" = now()
       where id = $1 and ("lastUsedAt" is null or "lastUsedAt" < now() - interval '5 minutes')`,
      [tokenId],
    );
  }
}
