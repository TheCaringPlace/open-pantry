type ReportQueryPool = {
  connect(): Promise<{
    query(query: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
    release(): void;
  }>;
};

export async function executeReportQueries(
  pool: ReportQueryPool,
  queries: { id: string; sql: string }[],
  filters: { from: string; to: string; facilityId?: string | undefined },
): Promise<Record<string, Record<string, unknown>[]>> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const datasets: Record<string, Record<string, unknown>[]> = {};
    for (const query of queries) {
      const result = await client.query(query.sql, [
        filters.from,
        filters.to,
        filters.facilityId ?? null,
      ]);
      datasets[query.id] = result.rows.filter(isReportRow);
    }
    await client.query("COMMIT");
    return datasets;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

function isReportRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
