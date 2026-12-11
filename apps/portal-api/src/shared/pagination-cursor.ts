import {
  paginationCursorSchema,
  type PaginationCursor,
} from "@thecaringplace/open-pantry-contracts";

export function encodePaginationCursor(cursor: PaginationCursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodePaginationCursor(
  cursor: string,
  sorting: Pick<PaginationCursor, "sortBy" | "sortDirection" | "sortType">,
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
