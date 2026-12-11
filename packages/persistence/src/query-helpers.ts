import type { AdvancedFilter } from "@thecaringplace/open-pantry-contracts";
import { sql, type RawBuilder } from "kysely";

export function searchPattern(search: string): string {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

export function timestampDateWindowCondition(
  column: string,
  from: string,
  to: string,
): RawBuilder<boolean> {
  const timestamp = sql.ref(column);
  // Keep the exact local-date predicate alongside this broad UTC bound. The extra UTC dates safely
  // enclose civil time-zone conversions while allowing PostgreSQL to use a timestamp index.
  return sql<boolean>`(${timestamp} >= (${from}::date - interval '1 day') and ${timestamp} < (${to}::date + interval '2 days'))`;
}

export function paginationConditions(options: {
  cursor?: string | null | undefined;
  search?: string | null | undefined;
}): RawBuilder<boolean>[] {
  return [
    ...(options.cursor ? [sql<boolean>`${sql.ref("id")} > ${options.cursor}`] : []),
    ...(options.search
      ? [sql<boolean>`${sql.ref("name")} ilike ${searchPattern(options.search)}`]
      : []),
  ];
}

export function advancedFilterCondition(
  tableAlias: string,
  filter: AdvancedFilter,
  allowedFields: ReadonlySet<string>,
): RawBuilder<boolean> {
  const path = filter.field.split(".");
  const isCustomField =
    path.length === 2 &&
    path[0] === "customFields" &&
    /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(path[1] ?? "");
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
  if (
    filter.operator === "notEquals" ||
    filter.operator === "greaterThan" ||
    filter.operator === "greaterThanOrEqual" ||
    filter.operator === "lessThan" ||
    filter.operator === "lessThanOrEqual"
  ) {
    if (!filter.valueType) {
      return sql<boolean>`false`;
    }
    const comparableValue =
      filter.valueType === "number"
        ? sql<
            number | null
          >`case when ${value} ~ '^-?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then (${value})::numeric end`
        : value;
    const compareTo =
      filter.valueType === "number" ? sql<number>`${filter.value}::numeric` : filter.value;
    switch (filter.operator) {
      case "notEquals":
        return sql<boolean>`(${comparableValue}) <> ${compareTo}`;
      case "greaterThan":
        return sql<boolean>`(${comparableValue}) > ${compareTo}`;
      case "greaterThanOrEqual":
        return sql<boolean>`(${comparableValue}) >= ${compareTo}`;
      case "lessThan":
        return sql<boolean>`(${comparableValue}) < ${compareTo}`;
      case "lessThanOrEqual":
        return sql<boolean>`(${comparableValue}) <= ${compareTo}`;
    }
  }
  return filter.operator === "equals"
    ? sql<boolean>`((${value}) = ${filter.value} or ${jsonValue} @> to_jsonb(array[${filter.value}]))`
    : sql<boolean>`(${value}) ilike ${searchPattern(filter.value)}`;
}
