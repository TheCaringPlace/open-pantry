import { useEffect, useState } from "preact/hooks";
import { resolveAuditActorNames } from "./audit-api.js";

export function useAuditActorNames(actorIds: readonly string[]): Record<string, string> {
  const [actorNames, setActorNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void resolveAuditActorNames([...actorIds])
      .then((names) => {
        if (active) {
          setActorNames(names);
        }
        return names;
      })
      .catch(() => {
        if (active) {
          setActorNames({});
        }
        return {};
      });
    return () => {
      active = false;
    };
  }, [actorIds]);

  return actorNames;
}
