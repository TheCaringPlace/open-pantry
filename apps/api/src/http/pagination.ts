import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import { sql, type RawBuilder } from "kysely";

export function searchPattern(search: string): string {
  const escaped = search.replace(/[\\%_]/g, "\\$&");
  return `%${escaped}%`;
}

export function advancedFilterCondition(
  tableAlias: string,
  filter: AdvancedFilter,
  allowedFields: ReadonlySet<string>,
): RawBuilder<boolean> {
  const path = filter.field.split(".");
  const isCustomField =
    path.length === 2 && path[0] === "customFields" && /^[a-z][a-z0-9_]{0,63}$/.test(path[1] ?? "");
  const isNestedField =
    path.length === 2 &&
    allowedFields.has(path[0] ?? "") &&
    /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(path[1] ?? "");
  if (
    !allowedFields.has(filter.field) &&
    !(isCustomField && allowedFields.has("customFields")) &&
    !isNestedField
  ) {
    return sql<boolean>`false`;
  }

  const value =
    path.length === 2
      ? sql<string | null>`to_jsonb(${sql.ref(tableAlias)}) -> ${path[0]} ->> ${path[1]}`
      : sql<string | null>`to_jsonb(${sql.ref(tableAlias)}) ->> ${path[0]}`;
  const jsonValue = sql`to_jsonb(${sql.ref(tableAlias)}) -> ${path[0]}`;
  return filter.operator === "equals"
    ? sql<boolean>`((${value}) = ${filter.value} or ${jsonValue} @> to_jsonb(array[${filter.value}]))`
    : sql<boolean>`(${value}) ilike ${searchPattern(filter.value)}`;
}
