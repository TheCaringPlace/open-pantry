import {
  paginationCursorSchema,
  type PaginationCursor,
} from "@thecaringplace/open-pantry-contracts";

export type PaginationSorting = Pick<PaginationCursor, "sortBy" | "sortDirection" | "sortType">;

export function paginationSorting(
  query: {
    sortBy?: string | undefined;
    sortDirection?: "asc" | "desc" | undefined;
    sortType?: "text" | "number" | undefined;
  },
  defaults: PaginationSorting,
): PaginationSorting {
  return {
    sortBy: query.sortBy ?? defaults.sortBy,
    sortDirection: query.sortDirection ?? defaults.sortDirection,
    sortType: query.sortType ?? defaults.sortType,
  };
}

export function encodePaginationCursor(cursor: PaginationCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodePaginationCursor(
  cursor: string,
  sorting: PaginationSorting,
): PaginationCursor | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    const parsed = paginationCursorSchema.safeParse(value);
    if (
      !parsed.success ||
      parsed.data.sortBy !== sorting.sortBy ||
      parsed.data.sortDirection !== sorting.sortDirection ||
      parsed.data.sortType !== sorting.sortType
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function nextPaginationCursor(
  rows: readonly { id: string; sortValue: string | number | null }[],
  pageSize: number,
  sorting: PaginationSorting,
): string | undefined {
  const lastItem = rows[pageSize - 1];
  if (rows.length <= pageSize || !lastItem) {
    return undefined;
  }
  return encodePaginationCursor({
    id: lastItem.id,
    sortValue: lastItem.sortValue === null ? null : String(lastItem.sortValue),
    ...sorting,
  });
}
