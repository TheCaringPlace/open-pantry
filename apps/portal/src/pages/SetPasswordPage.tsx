import type { TargetedEvent } from "preact";
import { useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { Button, Notice, postAuth, RequiredIndicator } from "@thecaringplace/open-pantry-ui";

export default function SetPasswordPage() {
  const searchParams = new URLSearchParams(window.location.search);
  const token = searchParams.get("token");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(
    searchParams.has("error")
      ? "This password setup link is invalid or has expired. Ask an administrator to send a new one."
      : null,
  );
  const [complete, setComplete] = useState(false);
  const authMutation = useMutation({
    mutationFn: ({ tokenValue, passwordValue }: { tokenValue: string; passwordValue: string }) =>
      postAuth("reset-password", { token: tokenValue, newPassword: passwordValue }),
    gcTime: 0,
  });

  async function submit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setError(null);
    if (!token) {
      setError(
        "This password setup link is invalid or has expired. Ask an administrator to send a new one.",
      );
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    try {
      const { response, result } = await authMutation.mutateAsync({
        tokenValue: token,
        passwordValue: password,
      });
      if (!response.ok) {
        throw new Error(result.message ?? "The request could not be completed.");
      }
      setComplete(true);
      setPassword("");
      setConfirmation("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to set your password.");
    } finally {
      authMutation.reset();
    }
  }

  return (
    <main class="min-h-screen bg-slate-100 px-4 py-10 text-slate-800 sm:px-7">
      <section class="mx-auto max-w-xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <a class="font-semibold text-teal-800 hover:underline" href="/portal/">
            The Caring Place
          </a>
          <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900">Set your password</h1>
          <p class="mt-2 text-slate-600">
            Choose a password with at least 12 characters to finish setting up your account.
          </p>
        </div>

        {error && (
          <Notice tone="warning" role="alert">
            {error}
          </Notice>
        )}
        {complete && (
          <div class="space-y-4">
            <Notice>Your password is set. You can now sign in.</Notice>
            <a
              class="inline-flex min-h-11 items-center rounded-lg bg-teal-700 px-5 font-semibold text-white no-underline hover:bg-teal-800"
              href="/portal/"
            >
              Go to sign in
            </a>
          </div>
        )}
        {!complete && token && (
          <form class="space-y-4" onSubmit={(event) => void submit(event)}>
            <label class="block space-y-2 font-medium">
              <span>
                New password
                <RequiredIndicator />
              </span>
              <input
                autoComplete="new-password"
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                minLength={12}
                onInput={(event) => setPassword(event.currentTarget.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <label class="block space-y-2 font-medium">
              <span>
                Confirm new password
                <RequiredIndicator />
              </span>
              <input
                autoComplete="new-password"
                class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                minLength={12}
                onInput={(event) => setConfirmation(event.currentTarget.value)}
                required
                type="password"
                value={confirmation}
              />
            </label>
            <Button variant="secondary" disabled={authMutation.isPending} type="submit">
              {authMutation.isPending ? "Saving…" : "Set password"}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}
