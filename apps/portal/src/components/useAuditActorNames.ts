import { useQuery } from "@tanstack/preact-query";
import { resolveAuditActorNames } from "./audit-api.js";

export function useAuditActorNames(actorIds: readonly string[]): Record<string, string> {
  const query = useQuery({
    queryKey: ["audit-actor-names", [...actorIds].toSorted()],
    queryFn: () => resolveAuditActorNames([...actorIds]),
    enabled: actorIds.length > 0,
  });
  return query.data ?? {};
}
