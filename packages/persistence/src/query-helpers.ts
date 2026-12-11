import type { AdvancedFilter, PaginationCursor } from "@thecaringplace/open-pantry-contracts";
import { sql, type RawBuilder } from "kysely";

const noArrayFields: ReadonlySet<string> = new Set();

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

function allowedFieldPath(field: string, allowedFields: ReadonlySet<string>): string[] | null {
  const path = field.split(".");
  const validProperty = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(path[1] ?? "");
  const isCustomField = path.length === 2 && path[0] === "customFields" && validProperty;
  const isNestedField = path.length === 2 && allowedFields.has(path[0] ?? "") && validProperty;
  return allowedFields.has(field) ||
    (isCustomField && allowedFields.has("customFields")) ||
    isNestedField
    ? path
    : null;
}

export function sortableFieldExpression(
  tableAlias: string,
  sortBy: string,
  sortType: "text" | "number",
  allowedFields: ReadonlySet<string>,
  jsonFields: ReadonlySet<string>,
  arrayFields: ReadonlySet<string> = noArrayFields,
): RawBuilder<string | number | null> {
  const path = allowedFieldPath(sortBy, allowedFields);
  let value: RawBuilder<string | null>;
  if (!path) {
    value = sql<string | null>`${sql.ref(`${tableAlias}.id`)}`;
  } else if (path.length === 2) {
    const root = path[0];
    const property = path[1];
    if (!root || !property) {
      value = sql<string | null>`${sql.ref(`${tableAlias}.id`)}`;
    } else if (jsonFields.has(root)) {
      value = sql<string | null>`${sql.ref(`${tableAlias}.${root}`)} ->> ${property}`;
    } else {
      value = sql<string | null>`to_jsonb(${sql.ref(`${tableAlias}.${root}`)}) ->> ${property}`;
    }
  } else if (jsonFields.has(path[0] ?? "")) {
    value = sql<string | null>`${sql.ref(`${tableAlias}.${path[0]}`)}::text`;
  } else if (arrayFields.has(path[0] ?? "")) {
    value = sql<string | null>`to_jsonb(${sql.ref(`${tableAlias}.${path[0]}`)})::text`;
  } else {
    value = sql<string | null>`${sql.ref(`${tableAlias}.${path[0]}`)}`;
  }
  return sortableValueExpression(value, sortType);
}

export function sortableValueExpression(
  value: RawBuilder<string | null>,
  sortType: "text" | "number",
): RawBuilder<string | number | null> {
  const textValue = sql<string | null>`${value}::text`;
  if (sortType === "text") {
    return textValue;
  }
  return sql<
    number | null
  >`case when ${textValue} ~ '^-?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' then (${textValue})::numeric end`;
}

export function sortableCursorCondition(
  tableAlias: string,
  sortValue: RawBuilder<string | number | null>,
  cursor: PaginationCursor,
  direction: "asc" | "desc",
  sortType: "text" | "number",
): RawBuilder<boolean> {
  if (cursor.sortValue === null) {
    return sql<boolean>`(${sortValue} is null and ${sql.ref(`${tableAlias}.id`)} > ${cursor.id})`;
  }
  const comparison = direction === "asc" ? sql.raw(">") : sql.raw("<");
  const value =
    sortType === "number" ? sql<number>`${cursor.sortValue}::numeric` : cursor.sortValue;
  return sql<boolean>`((${sortValue} ${comparison} ${value}) or (${sortValue} is null) or (${sortValue} = ${value} and ${sql.ref(`${tableAlias}.id`)} > ${cursor.id}))`;
}

export function advancedFilterCondition(
  tableAlias: string,
  filter: AdvancedFilter,
  allowedFields: ReadonlySet<string>,
): RawBuilder<boolean> {
  const path = allowedFieldPath(filter.field, allowedFields);
  if (!path) {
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
