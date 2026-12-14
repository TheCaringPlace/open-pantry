import { useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import { ErrorContent, Button, Notice, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import type { PersonalAccessToken } from "@thecaringplace/open-pantry-contracts";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import {
  createPersonalAccessToken,
  listPersonalAccessTokens,
  revokePersonalAccessToken,
} from "./api.js";
import { AdminCard } from "../components/AdminCard.js";

export default function AccessTokensPage() {
  useRecentItem({ type: "page", link: "/portal/access-tokens" });
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState<30 | 90 | 365>(90);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const tokensQuery = useQuery({
    queryKey: ["personal-access-tokens"],
    queryFn: listPersonalAccessTokens,
  });
  const tokens = tokensQuery.data ?? [];
  const createMutation = useMutation({
    mutationFn: createPersonalAccessToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["personal-access-tokens"] }),
    gcTime: 0,
  });
  const revokeMutation = useMutation({
    mutationFn: revokePersonalAccessToken,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["personal-access-tokens"] }),
  });
  const loading = tokensQuery.isPending;
  const working = createMutation.isPending || revokeMutation.isPending;
  const loadError = getQueryError(
    tokensQuery.error,
    tokensQuery.isError,
    "Unable to load personal access tokens.",
  );

  async function handleCreate(event: SubmitEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setNewToken(null);
    try {
      const created = await createMutation.mutateAsync({ name, expiresInDays });
      setNewToken(created.token);
      setName("");
      setNotice("Token created. Copy it now; it will not be shown again.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to create the token.");
    } finally {
    }
  }

  async function handleRevoke(token: PersonalAccessToken) {
    if (!window.confirm(`Revoke “${token.name}”? Any application using it will lose API access.`)) {
      return;
    }
    setError(null);
    setNotice(null);
    setNewToken(null);
    try {
      await revokeMutation.mutateAsync(token.id);
      setNotice(`“${token.name}” was revoked.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to revoke the token.");
    } finally {
    }
  }

  async function copyToken() {
    if (!newToken) {
      return;
    }
    try {
      await navigator.clipboard.writeText(newToken);
      setNotice("Token copied to the clipboard.");
    } catch {
      setError("Unable to access the clipboard. Select and copy the token manually.");
    }
  }

  return (
    <div class="max-w-3xl space-y-6">
      <PageHeading title="API tokens" />
      <AdminCard class="space-y-5">
        <p class="text-sm leading-6 text-slate-600">
          Create tokens for applications that need to call the Pantry Manager API as you. They
          inherit your current account permissions. Treat each token like a password and do not
          share it.
        </p>

        {(error ?? loadError) && (
          <Notice tone="warning" role="alert">
            <ErrorContent error={error ?? loadError} />
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}

        {newToken && (
          <div class="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
            <p class="font-semibold text-amber-950">Copy this token now</p>
            <p class="text-sm leading-6 text-amber-900">
              It is only displayed once. If you lose it, revoke it and create a replacement.
            </p>
            <code class="block overflow-wrap-anywhere rounded bg-white p-3 text-sm text-slate-900">
              {newToken}
            </code>
            <Button onClick={() => void copyToken()} type="button" variant="secondary">
              Copy token
            </Button>
          </div>
        )}

        <form class="space-y-4 border-t border-slate-200 pt-5" onSubmit={handleCreate}>
          <h2 class="text-lg font-semibold text-slate-900">Create a token</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="space-y-1 text-sm font-medium text-slate-700" for="token-name">
              <span>
                Token name
                <RequiredIndicator />
              </span>
              <input
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base"
                id="token-name"
                maxLength={80}
                onInput={(event) => setName(event.currentTarget.value)}
                required
                value={name}
              />
            </label>
            <label class="space-y-1 text-sm font-medium text-slate-700" for="token-expiry">
              <span>Expires after</span>
              <select
                class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base"
                id="token-expiry"
                onChange={(event) => setExpiresInDays(parseExpiryDays(event.currentTarget.value))}
                value={expiresInDays}
              >
                <option value={30}>30 days</option>
                <option value={90}>90 days</option>
                <option value={365}>1 year</option>
              </select>
            </label>
          </div>
          <Button disabled={working || !name.trim()} type="submit" variant="primary">
            {working ? "Please wait…" : "Create API token"}
          </Button>
        </form>

        <div class="space-y-3 border-t border-slate-200 pt-5">
          <div>
            <h2 class="text-lg font-semibold text-slate-900">Active tokens</h2>
            <p class="text-sm leading-6 text-slate-600">
              You can have up to 10 active tokens. Revocation takes effect immediately.
            </p>
          </div>
          {loading && <p class="text-sm text-slate-500">Loading tokens…</p>}
          {!loading && tokens.length === 0 && (
            <p class="text-sm text-slate-500">You do not have any active tokens.</p>
          )}
          {!loading && tokens.length > 0 && (
            <ul class="divide-y divide-slate-200">
              {tokens.map((token) => (
                <li class="flex flex-wrap items-center justify-between gap-3 py-4" key={token.id}>
                  <div class="min-w-0 space-y-1">
                    <p class="font-semibold text-slate-900">{token.name}</p>
                    <p class="text-sm text-slate-600">
                      Expires {formatDate(token.expiresAt)} · Last used{" "}
                      {formatDate(token.lastUsedAt)}
                    </p>
                  </div>
                  <Button
                    disabled={working}
                    onClick={() => void handleRevoke(token)}
                    type="button"
                    variant="secondary"
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div class="space-y-2 border-t border-slate-200 pt-5">
          <h2 class="text-lg font-semibold text-slate-900">Use a token</h2>
          <p class="text-sm leading-6 text-slate-600">
            Send it as a bearer token in the <code>Authorization</code> header. For example:
          </p>
          <pre
            aria-label="Example API request"
            class="overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100"
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Keyboard access is needed for horizontal scrolling.
            tabIndex={0}
          >
            <code>{`curl -H "Authorization: Bearer YOUR_TOKEN" 'https://your-pantry.example/api/people?role=client'`}</code>
          </pre>
        </div>
      </AdminCard>
    </div>
  );
}

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleDateString() : "never";
}

function parseExpiryDays(value: string): 30 | 90 | 365 {
  if (value === "30") {
    return 30;
  }
  if (value === "365") {
    return 365;
  }
  return 90;
}
