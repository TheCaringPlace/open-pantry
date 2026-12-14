import { useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import type { VolunteerBadgeStatusResponse } from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import {
  getVolunteerBadge,
  getVolunteerBadgeForPrint,
  issueVolunteerBadge,
  revokeVolunteerBadge,
} from "../people/api.js";
import { useBadgePrint, type BadgePreviewControls } from "../people/useBadgePrint.js";
import { VolunteerBadgePrint } from "./VolunteerBadgePrint.js";

export function VolunteerBadgePanel({
  personId,
  displayName,
  isActive,
  preview,
}: {
  personId: string;
  displayName: string;
  isActive: boolean;
  preview?: BadgePreviewControls;
}) {
  const [error, setError] = useState<string | Error | null>(null);
  const queryClient = useQueryClient();
  const queryKey = ["volunteer-badge", personId] as const;
  const statusQuery = useQuery({
    queryKey,
    queryFn: () => getVolunteerBadge(personId),
  });
  const status = statusQuery.data ?? null;
  const { prepare, token, clearPreview } = useBadgePrint({
    queryKey,
    status,
    issue: () => issueVolunteerBadge(personId),
    reprint: () => getVolunteerBadgeForPrint(personId),
    preview,
  });
  const revokeMutation = useMutation({
    mutationFn: () => revokeVolunteerBadge(personId),
    onSuccess: () =>
      queryClient.setQueryData<VolunteerBadgeStatusResponse>(queryKey, {
        active: false,
        createdAt: null,
      }),
  });
  const loading = statusQuery.isPending;
  const busy = prepare.isPending || revokeMutation.isPending;
  const loadError = getQueryError(
    statusQuery.error,
    statusQuery.isError,
    "Unable to load badge status.",
  );

  async function prepareBadge(action: "issue" | "reprint") {
    if (
      action === "issue" &&
      status?.active &&
      !window.confirm(
        "Generating a new badge will immediately disable the current badge. Continue?",
      )
    ) {
      return;
    }
    setError(null);
    try {
      await prepare.mutateAsync(action);
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to prepare the volunteer badge.");
    }
  }

  async function revoke() {
    if (!window.confirm("Revoke this volunteer badge? It will stop working immediately.")) {
      return;
    }
    setError(null);
    try {
      await revokeMutation.mutateAsync();
      clearPreview();
    } catch (cause) {
      setError(cause instanceof Error ? cause : "Unable to revoke the volunteer badge.");
    }
  }

  return (
    <section class="max-w-7xl space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h2 class="text-lg font-semibold">Volunteer badge</h2>
      <p class="text-sm text-slate-600">
        Create a printable badge volunteers can use to check in and out.
      </p>
      {(error ?? loadError) && (
        <Notice role="alert" tone="warning">
          <ErrorContent error={error ?? loadError} />
        </Notice>
      )}
      {status?.active && (
        <p class="text-sm text-slate-600">
          Badge active
          {status.createdAt ? ` · issued ${new Date(status.createdAt).toLocaleString()}` : ""}
        </p>
      )}
      {!isActive && (
        <p class="text-sm text-amber-800">Inactive volunteers cannot receive a badge.</p>
      )}
      {status?.active && !loading && (
        <div class="flex flex-wrap gap-3">
          <Button
            disabled={busy || !isActive}
            onClick={() => void prepareBadge("reprint")}
            type="button"
          >
            {prepare.isPending && prepare.variables === "reprint" ? "Preparing…" : "Reprint badge"}
          </Button>
          <Button
            disabled={busy || !isActive}
            onClick={() => void prepareBadge("issue")}
            type="button"
            variant="secondary"
          >
            {prepare.isPending && prepare.variables === "issue" ? "Replacing…" : "Replace badge"}
          </Button>
          <Button disabled={busy} onClick={() => void revoke()} type="button" variant="secondary">
            Revoke badge
          </Button>
        </div>
      )}
      {(!status?.active || loading) && (
        <Button
          disabled={busy || loading || status === null || !isActive}
          onClick={() => void prepareBadge("issue")}
          type="button"
        >
          {(() => {
            if (loading) {
              return "Loading…";
            }
            if (busy) {
              return "Generating…";
            }
            return "Generate badge";
          })()}
        </Button>
      )}
      {isActive && !busy && token && (
        <VolunteerBadgePrint key={token} displayName={displayName} token={token} />
      )}
    </section>
  );
}
