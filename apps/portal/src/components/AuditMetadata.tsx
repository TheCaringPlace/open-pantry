import { AdminCard } from "./AdminCard.js";
import { useMemo } from "preact/hooks";
import type { User } from "@thecaringplace/open-pantry-contracts";
import { useAuditActorNames } from "./useAuditActorNames.js";

export function AuditMetadata({
  audit,
  additionalDetails = [],
  label = "Record history",
}: {
  audit: Pick<User, "createdBy" | "createdAt" | "updatedBy" | "updatedAt">;
  additionalDetails?: Array<{ label: string; value: string | null }>;
  label?: string;
}) {
  const actorIds = useMemo(
    () => [
      ...new Set([audit.createdBy, audit.updatedBy].filter((id): id is string => id !== null)),
    ],
    [audit.createdBy, audit.updatedBy],
  );
  const actorNames = useAuditActorNames(actorIds);

  return (
    <AdminCard aria-label={`${label} history`} padding="compact">
      <h2 class="mb-3 text-lg font-semibold text-slate-900">Record history</h2>
      <dl class="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt class="font-semibold text-slate-700">{label} · created</dt>
          <dd class="text-slate-600">
            {formatTimestamp(audit.createdAt)} · {formatActor(audit.createdBy, actorNames)}
          </dd>
        </div>
        <div>
          <dt class="font-semibold text-slate-700">Updated</dt>
          <dd class="text-slate-600">
            {formatTimestamp(audit.updatedAt)} · {formatActor(audit.updatedBy, actorNames)}
          </dd>
        </div>
        {additionalDetails.map(({ label: detailLabel, value }) => (
          <div key={detailLabel}>
            <dt class="font-semibold text-slate-700">{detailLabel}</dt>
            <dd class="text-slate-600">{value || "Not recorded"}</dd>
          </div>
        ))}
      </dl>
    </AdminCard>
  );
}

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

function formatActor(value: string | null, names: Record<string, string>): string {
  return value ? (names[value] ?? "Unknown user") : "System / legacy";
}
