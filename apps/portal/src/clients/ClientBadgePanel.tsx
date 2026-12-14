import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import type { ClientBadgeStatusResponse } from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Button, Notice, useBranding } from "@thecaringplace/open-pantry-ui";
import { getClientBadge, issueClientBadge, revokeClientBadge } from "../people/api.js";

export function ClientBadgePanel({
  clientId,
  displayName,
}: {
  clientId: string;
  displayName: string;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | Error | null>(null);
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: ["client-badge", clientId],
    queryFn: () => getClientBadge(clientId),
  });
  const status = statusQuery.data ?? null;
  const loadError = getQueryError(
    statusQuery.error,
    statusQuery.isError,
    "Unable to load client badge status.",
  );
  const issueMutation = useMutation({
    mutationFn: () => issueClientBadge(clientId),
    onSuccess: (issued) =>
      queryClient.setQueryData<ClientBadgeStatusResponse>(["client-badge", clientId], {
        active: true,
        createdAt: issued.createdAt,
      }),
  });
  const revokeMutation = useMutation({
    mutationFn: () => revokeClientBadge(clientId),
    onSuccess: () =>
      queryClient.setQueryData<ClientBadgeStatusResponse>(["client-badge", clientId], {
        active: false,
        createdAt: null,
      }),
  });
  const busy = issueMutation.isPending || revokeMutation.isPending;

  async function generate() {
    if (
      status?.active &&
      !window.confirm("Generating a new badge will disable the current badge. Continue?")
    ) {
      return;
    }
    setError(null);
    try {
      const issued = await issueMutation.mutateAsync();
      setToken(issued.token);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to generate client badge.");
    } finally {
    }
  }

  async function revoke() {
    if (!window.confirm("Revoke this client badge? It will stop working immediately.")) {
      return;
    }
    setError(null);
    try {
      await revokeMutation.mutateAsync();
      setToken(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to revoke client badge.");
    } finally {
    }
  }

  return (
    <section class="max-w-7xl space-y-4 rounded-xl border border-slate-200 bg-white p-5">
      <h2 class="text-lg font-semibold">Client badge</h2>
      <p class="text-sm text-slate-600">
        Create a printable barcode clients can use to start and complete visits at the client kiosk.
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
      <div class="flex flex-wrap gap-3">
        <Button
          disabled={busy || status === null || statusQuery.isPending}
          onClick={() => void generate()}
          type="button"
        >
          {getBadgeActionLabel(busy, status?.active ?? false)}
        </Button>
        {status?.active && (
          <Button disabled={busy} onClick={() => void revoke()} type="button" variant="secondary">
            Revoke badge
          </Button>
        )}
      </div>
      {token && <ClientBadgePrint displayName={displayName} token={token} />}
    </section>
  );
}

function ClientBadgePrint({ displayName, token }: { displayName: string; token: string }) {
  const { branding } = useBranding();
  const [source, setSource] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const request = { active: true };
    void (async () => {
      try {
        const { toSVG } = await import("bwip-js/browser");
        const svg = toSVG({
          bcid: "code128",
          text: `~OP2:${token}`,
          scale: 3,
          height: 18,
          padding: 10,
          backgroundcolor: "FFFFFF",
          barcolor: "000000",
        });
        if (request.active) {
          setSource(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
        }
      } catch {
        if (request.active) {
          setError(true);
        }
      }
    })();
    return () => {
      request.active = false;
    };
  }, [token]);
  return (
    <div class="mt-4 rounded-xl border border-slate-200 p-4">
      <style>{`@media print {@page{size:4in 2.5in;margin:.1in}body *{visibility:hidden!important}.client-badge-print,.client-badge-print *{visibility:visible!important}.client-badge-print{position:fixed!important;inset:0!important;display:flex!important;width:3.75in!important;height:2.25in!important;margin:auto!important;padding:.15in!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;border:1px solid #334155!important;background:white!important;color:#0f172a!important;font-family:sans-serif!important;text-align:center}.client-badge-print img{width:100%!important;max-height:.95in!important;object-fit:contain!important}.client-badge-screen-only{display:none!important}}`}</style>
      <div class="client-badge-print mx-auto flex max-w-md flex-col items-center rounded-lg border border-slate-300 p-5 text-center">
        <h1 class="text-xs font-bold tracking-widest text-slate-600">{branding.pantryName}</h1>
        <p class="mt-1 text-xs font-medium text-slate-600">Client</p>
        <h2 class="mt-1 text-xl font-bold text-slate-900">{displayName}</h2>
        {source && (
          <img class="my-2 w-full" src={source} alt={`Client barcode badge for ${displayName}`} />
        )}
        {error && <p role="alert">Unable to prepare barcode.</p>}
        {!source && !error && <output>Preparing barcode…</output>}
      </div>
      <div class="client-badge-screen-only mt-4 flex items-center justify-between gap-3">
        <span class="break-all font-mono text-sm">{token}</span>
        <Button disabled={!source} onClick={() => window.print()} type="button">
          Print badge
        </Button>
      </div>
    </div>
  );
}

function getBadgeActionLabel(busy: boolean, active: boolean): string {
  if (busy) {
    return "Working…";
  }
  if (active) {
    return "Replace badge";
  }
  return "Generate badge";
}
