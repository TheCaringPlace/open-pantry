import { useEffect, useMemo, useState } from "preact/hooks";
import type { User } from "@thecaringplace/open-pantry-contracts";
import { resolveAuditActorNames } from "./audit-api.js";

export function AuditMetadata({
  audit,
  label = "Record history",
}: {
  audit: Pick<User, "createdBy" | "createdAt" | "updatedBy" | "updatedAt">;
  label?: string;
}) {
  const actorIds = useMemo(
    () => [
      ...new Set([audit.createdBy, audit.updatedBy].filter((id): id is string => id !== null)),
    ],
    [audit.createdBy, audit.updatedBy],
  );
  const [actorNames, setActorNames] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    void resolveAuditActorNames(actorIds)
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

  return (
    <section
      aria-label={`${label} history`}
      class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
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
      </dl>
    </section>
  );
}

function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

function formatActor(value: string | null, names: Record<string, string>): string {
  return value ? (names[value] ?? "Unknown user") : "System / legacy";
}
