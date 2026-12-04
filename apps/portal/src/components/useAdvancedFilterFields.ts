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
      ...(field.fieldType === "number"
        ? { valueType: "number" as const }
        : field.fieldType === "date"
          ? { valueType: "date" as const }
          : field.fieldType === "datetime"
            ? { valueType: "datetime" as const }
            : {}),
      ...(field.referenceTarget ? { referenceTarget: field.referenceTarget } : {}),
      ...(field.fieldType === "boolean"
        ? {
            options: [
              { label: "Yes", value: "true" },
              { label: "No", value: "false" },
            ],
          }
        : field.options.length > 0
          ? { options: field.options }
          : {}),
    }));
    const configuredKeys = new Set(configured.map(({ key }) => key));
    const persisted = [
      ...(entityType === "person"
        ? [
            {
              key: "roles",
              label: "Role",
              options: [
                { label: "Client", value: "client" },
                { label: "Volunteer", value: "volunteer" },
              ],
            },
          ]
        : []),
      { key: "id", label: "Record ID" },
      { key: "createdAt", label: "Created at", valueType: "datetime" as const },
      { key: "createdBy", label: "Created by" },
      { key: "updatedAt", label: "Updated at", valueType: "datetime" as const },
      { key: "updatedBy", label: "Updated by" },
    ].filter(({ key }) => !configuredKeys.has(key));
    return [...configured, ...persisted];
  }, [entityType, fields]);
  return { fields: filterFields, loading, error };
}
