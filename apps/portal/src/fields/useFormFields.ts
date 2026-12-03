import { useEffect, useMemo, useState } from "preact/hooks";
import { listFieldDefinitions, type FieldEntity, type FormField } from "./api.js";

export function useFormFields(entityType: FieldEntity) {
  const [fields, setFields] = useState<FormField[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fieldsByKey = useMemo(() => new Map(fields.map((field) => [field.key, field])), [fields]);

  useEffect(() => {
    let active = true;
    void listFieldDefinitions(entityType)
      .then((definitions) => {
        if (active) {
          setFields(definitions);
        }
        return undefined;
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : "Unable to load form configuration.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [entityType]);

  return { fields, fieldsByKey, loading, error };
}
