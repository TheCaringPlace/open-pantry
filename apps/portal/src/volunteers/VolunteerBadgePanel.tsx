import { useEffect, useState } from "preact/hooks";
import type { VolunteerBadgeStatusResponse } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { getVolunteerBadge, issueVolunteerBadge, revokeVolunteerBadge } from "../people/api.js";
import { VolunteerBadgePrint } from "./VolunteerBadgePrint.js";

export function VolunteerBadgePanel({
  personId,
  displayName,
  isActive,
}: {
  personId: string;
  displayName: string;
  isActive: boolean;
}) {
  const [status, setStatus] = useState<VolunteerBadgeStatusResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void getVolunteerBadge(personId)
      .then((result) => {
        if (active) {
          setStatus(result);
        }
        return result;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load badge status.");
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
  }, [personId]);

  async function generate() {
    if (
      status?.active &&
      !window.confirm(
        "Generating a new badge will immediately disable the current badge. Continue?",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const issued = await issueVolunteerBadge(personId);
      setToken(issued.token);
      setStatus({ active: true, createdAt: issued.createdAt });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to generate a volunteer badge.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    if (!window.confirm("Revoke this volunteer badge? It will stop working immediately.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await revokeVolunteerBadge(personId);
      setToken(null);
      setStatus({ active: false, createdAt: null });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to revoke the volunteer badge.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="max-w-7xl space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h2 class="text-lg font-semibold">Volunteer badge</h2>
      <p class="text-sm text-slate-600">
        Create a printable badge volunteers can use to check in and out.
      </p>
      {error && (
        <Notice role="alert" tone="warning">
          {error}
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
          <Button disabled={busy || !isActive} onClick={() => void generate()} type="button">
            {busy ? "Generating…" : "Replace badge"}
          </Button>
          <Button disabled={busy} onClick={() => void revoke()} type="button" variant="secondary">
            Revoke badge
          </Button>
        </div>
      )}
      {(!status?.active || loading) && (
        <Button
          disabled={busy || loading || status === null || !isActive}
          onClick={() => void generate()}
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
      {token && <VolunteerBadgePrint displayName={displayName} token={token} />}
    </section>
  );
}
