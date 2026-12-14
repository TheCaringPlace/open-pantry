import { useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { z } from "zod";
import { Button, Notice } from "./primitives.js";

interface AuthControlsProps {
  onAuthenticated: () => void;
}

const authResponseSchema = z
  .object({
    message: z.string().optional(),
  })
  .passthrough();
type AuthResponse = z.infer<typeof authResponseSchema>;

function formValue(values: FormData, key: string): string {
  const value = values.get(key);
  return typeof value === "string" ? value : "";
}

export async function postAuth(path: string, payload: Record<string, unknown>) {
  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      "x-request-id": globalThis.crypto.randomUUID(),
    },
    body: JSON.stringify(payload),
  });
  const responseBody: unknown = await response.json().catch(() => ({}));
  const parsed = authResponseSchema.safeParse(responseBody);
  const result: AuthResponse = parsed.success ? parsed.data : {};
  return { response, result };
}

export function SignInForm({ onAuthenticated }: AuthControlsProps) {
  const [mode, setMode] = useState<"sign-in" | "reset-password">("sign-in");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const authMutation = useMutation({
    mutationFn: ({ path, payload }: { path: string; payload: Record<string, unknown> }) =>
      postAuth(path, payload),
    gcTime: 0,
  });

  return (
    <form
      class="mt-7 space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = new FormData(form);
        setError(null);
        setNotice(null);
        try {
          if (mode === "reset-password") {
            const resetEmail = formValue(values, "email").trim();
            const { response, result } = await authMutation.mutateAsync({
              path: "request-password-reset",
              payload: {
                email: resetEmail,
                redirectTo: `${window.location.origin}/portal/set-password`,
              },
            });
            if (!response.ok) {
              throw new Error(result.message ?? "Unable to request a password reset.");
            }
            setNotice("If an account exists for that email, a password reset link has been sent.");
            return;
          }

          const { response, result } = await authMutation.mutateAsync({
            path: "sign-in/email",
            payload: {
              email: formValue(values, "email").trim(),
              password: formValue(values, "password"),
              callbackURL: window.location.pathname,
            },
          });
          if (!response.ok) {
            throw new Error(result.message ?? "Sign-in failed. Check your details and try again.");
          }
          onAuthenticated();
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : "Sign-in failed. Please try again.");
        } finally {
          authMutation.reset();
        }
      }}
    >
      <label class="block space-y-2 font-medium">
        <span>Email</span>
        <input
          autoComplete="username"
          class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
          name="email"
          onInput={(event) => setEmail(event.currentTarget.value)}
          required
          type="email"
          value={email}
        />
      </label>
      {mode === "sign-in" ? (
        <>
          <label class="block space-y-2 font-medium">
            <span>Password</span>
            <input
              autoComplete="current-password"
              class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
              minLength={12}
              name="password"
              required
              type="password"
            />
          </label>
        </>
      ) : (
        <div class="space-y-3">
          <p class="text-sm text-slate-600">
            Enter your email address and we’ll send a link if an account exists.
          </p>
        </div>
      )}
      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}
      <div class="flex flex-wrap items-center justify-between gap-3">
        {mode === "sign-in" ? (
          <Button
            variant="text"
            onClick={() => {
              setMode("reset-password");
              setError(null);
              setNotice(null);
            }}
            type="button"
          >
            Forgot your password?
          </Button>
        ) : (
          <Button
            variant="text"
            onClick={() => {
              setMode("sign-in");
              setError(null);
              setNotice(null);
            }}
            type="button"
          >
            Back to sign in
          </Button>
        )}
        <Button variant="primary" disabled={authMutation.isPending} type="submit">
          {(() => {
            if (authMutation.isPending) {
              return "Please wait…";
            }
            if (mode === "sign-in") {
              return "Sign in";
            }
            return "Send reset link";
          })()}
        </Button>
      </div>
    </form>
  );
}

export function PasswordChangeForm() {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const authMutation = useMutation({
    mutationFn: ({ path, payload }: { path: string; payload: Record<string, unknown> }) =>
      postAuth(path, payload),
    gcTime: 0,
  });

  return (
    <details class="rounded-lg border border-slate-200 p-4">
      <summary class="cursor-pointer font-semibold">Change password</summary>
      <form
        class="mt-4 space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const currentPassword = formValue(values, "currentPassword");
          const newPassword = formValue(values, "newPassword");
          const confirmPassword = formValue(values, "confirmPassword");
          setError(null);
          setNotice(null);
          if (newPassword !== confirmPassword) {
            setError("The new passwords do not match.");
            return;
          }
          if (currentPassword === newPassword) {
            setError("Choose a password different from your current password.");
            return;
          }
          try {
            const { response, result } = await authMutation.mutateAsync({
              path: "change-password",
              payload: {
                currentPassword,
                newPassword,
                revokeOtherSessions: true,
              },
            });
            if (!response.ok) {
              throw new Error(result.message ?? "Could not change your password.");
            }
            form.reset();
            setNotice("Password changed. Other active sessions have been signed out.");
          } catch (reason) {
            setError(reason instanceof Error ? reason.message : "Could not change your password.");
          } finally {
            authMutation.reset();
          }
        }}
      >
        <label class="block space-y-2 font-medium">
          <span>Current password</span>
          <input
            autoComplete="current-password"
            class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
            name="currentPassword"
            required
            type="password"
          />
        </label>
        <label class="block space-y-2 font-medium">
          <span>New password (at least 12 characters)</span>
          <input
            autoComplete="new-password"
            class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
            minLength={12}
            name="newPassword"
            required
            type="password"
          />
        </label>
        <label class="block space-y-2 font-medium">
          <span>Confirm new password</span>
          <input
            autoComplete="new-password"
            class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
            minLength={12}
            name="confirmPassword"
            required
            type="password"
          />
        </label>
        {error && (
          <Notice tone="warning" role="alert">
            {error}
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}
        <Button variant="dark" disabled={authMutation.isPending} type="submit">
          {authMutation.isPending ? "Updating…" : "Update password"}
        </Button>
      </form>
    </details>
  );
}
