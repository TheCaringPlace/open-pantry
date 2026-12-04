import { useMemo } from "preact/hooks";
import type { AdvancedFilterField } from "@thecaringplace/open-pantry-ui";
import type { FieldEntity, FormField } from "../fields/api.js";
import { useFormFields } from "../fields/useFormFields.js";

type ComparisonValueType = NonNullable<AdvancedFilterField["valueType"]>;

const comparisonValueTypes: Partial<Record<FormField["fieldType"], ComparisonValueType>> = {
  number: "number",
  date: "date",
  datetime: "datetime",
};

function getFieldOptions(field: FormField): AdvancedFilterField["options"] {
  if (field.fieldType === "boolean") {
    return [
      { label: "Yes", value: "true" },
      { label: "No", value: "false" },
    ];
  }
  return field.options.length > 0 ? field.options : undefined;
}

export function useAdvancedFilterFields(entityType: FieldEntity) {
  const { fields, loading, error } = useFormFields(entityType);
  const filterFields = useMemo<AdvancedFilterField[]>(() => {
    const configured = fields.map((field): AdvancedFilterField => {
      const valueType = comparisonValueTypes[field.fieldType];
      const options = getFieldOptions(field);
      return {
        key: field.isCustom ? `customFields.${field.key}` : field.key,
        label: field.label,
        ...(valueType ? { valueType } : {}),
        ...(field.referenceTarget ? { referenceTarget: field.referenceTarget } : {}),
        ...(options ? { options } : {}),
      };
    });
    const configuredKeys = new Set(configured.map(({ key }) => key));
    const persisted: AdvancedFilterField[] = [];
    if (entityType === "person") {
      persisted.push({
        key: "roles",
        label: "Role",
        options: [
          { label: "Client", value: "client" },
          { label: "Volunteer", value: "volunteer" },
        ],
      });
    }
    persisted.push(
      { key: "id", label: "Record ID" },
      { key: "createdAt", label: "Created at", valueType: "datetime" },
      { key: "createdBy", label: "Created by" },
      { key: "updatedAt", label: "Updated at", valueType: "datetime" },
      { key: "updatedBy", label: "Updated by" },
    );
    return [...configured, ...persisted.filter(({ key }) => !configuredKeys.has(key))];
  }, [entityType, fields]);
  return { fields: filterFields, loading, error };
}
