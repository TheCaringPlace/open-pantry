import { useMemo } from "preact/hooks";
import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import type { FieldEntity } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";

export function useAdvancedFilterFields(entityType: FieldEntity) {
  const { fields, loading, error } = useFormFields(entityType);
  const filterFields = useMemo<AdvancedFilterField[]>(() => {
    const configured = fields.map((field) => ({
      key: field.isCustom ? `customFields.${field.key}` : field.key,
      label: field.label,
      ...(field.referenceTarget ? { referenceTarget: field.referenceTarget } : {}),
      options:
        field.fieldType === "boolean"
          ? [
              { label: "Yes", value: "true" },
              { label: "No", value: "false" },
            ]
          : field.options.length > 0
            ? field.options
            : undefined,
    }));
    const configuredKeys = new Set(configured.map(({ key }) => key));
    const persisted = [
      { key: "id", label: "Record ID" },
      { key: "createdAt", label: "Created at" },
      { key: "createdBy", label: "Created by" },
      { key: "updatedAt", label: "Updated at" },
      { key: "updatedBy", label: "Updated by" },
    ].filter(({ key }) => !configuredKeys.has(key));
    return [...configured, ...persisted];
  }, [fields]);
  return { fields: filterFields, loading, error };
}
