import type { Pool } from "pg";

export class FinancialSummaryRepository {
  constructor(private readonly pool: Pool) {}

  read(filters: { year: number; type: "income" | "expense" }) {
    return this.pool
      .query<{
        year: number;
        month: number;
        type: "income" | "expense";
        category: string;
        name: string;
        value: number | string;
      }>(
        `select year, month, type, category, name, value
         from "financialSummaries"
         where year = $1 and type = $2
         order by month desc, category, name`,
        [filters.year, filters.type],
      )
      .then((result) =>
        result.rows.map((row) => ({
          ...row,
          month: String(row.month).padStart(2, "0"),
          value: Number(row.value),
        })),
      );
  }

  async readActuals(startKey: number, endKey: number) {
    const result = await this.pool.query<{
      type: "income" | "expense";
      category: string;
      name: string;
      actual: number | string;
    }>(
      `select type, category, name, sum(value)::numeric as actual
       from "financialSummaries"
       where year * 12 + month >= $1 and year * 12 + month <= $2
       group by type, category, name`,
      [startKey, endKey],
    );
    return result.rows.map((row) => ({ ...row, actual: Number(row.actual) }));
  }

  async import(
    rows: {
      year: number;
      month: string;
      type: "income" | "expense";
      category: string;
      name: string;
      value: number;
    }[],
  ) {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      for (const row of rows) {
        const month = Number(row.month);
        const existing = await client.query<{ category: string; name: string }>(
          `select category, name
             from "financialSummaries"
            where year = $1 and month = $2 and type = $3
              and regexp_replace(category, '[^[:alnum:]]', '', 'g') = regexp_replace($4, '[^[:alnum:]]', '', 'g')
              and regexp_replace(name, '[^[:alnum:]]', '', 'g') = regexp_replace($5, '[^[:alnum:]]', '', 'g')
            order by (category = $4 and name = $5) desc
            limit 1`,
          [row.year, month, row.type, row.category, row.name],
        );
        const matched = existing.rows[0];
        if (matched) {
          await client.query(
            `update "financialSummaries"
                set value = $6
              where year = $1 and month = $2 and type = $3 and category = $4 and name = $5`,
            [row.year, month, row.type, matched.category, matched.name, row.value],
          );
        } else {
          await client.query(
            `insert into "financialSummaries" (year, month, type, category, name, value)
             values ($1, $2, $3, $4, $5, $6)
             on conflict (year, month, type, category, name)
             do update set type = excluded.type, value = excluded.value`,
            [row.year, month, row.type, row.category, row.name, row.value],
          );
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
