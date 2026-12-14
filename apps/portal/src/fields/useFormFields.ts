import { useMemo } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import { getQueryErrorMessage } from "@thecaringplace/open-pantry-query";
import { listFieldDefinitions, type FieldEntity } from "./api.js";

export function useFormFields(entityType: FieldEntity) {
  const query = useQuery({
    queryKey: ["form-fields", entityType],
    queryFn: () => listFieldDefinitions(entityType),
  });
  const fields = query.data ?? EMPTY_FIELDS;
  const fieldsByKey = useMemo(() => new Map(fields.map((field) => [field.key, field])), [fields]);
  return {
    fields,
    fieldsByKey,
    loading: query.isPending,
    error: getQueryErrorMessage(query.error, query.isError, "Unable to load form configuration."),
  };
}

const EMPTY_FIELDS: Awaited<ReturnType<typeof listFieldDefinitions>> = [];
