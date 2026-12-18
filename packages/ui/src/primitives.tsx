import { ErrorContent } from "./error-content.js";
import type { ButtonHTMLAttributes, ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { CircleAlert, Info, LogOut } from "lucide-preact";
import { fetchApiResponse } from "@thecaringplace/open-pantry-api-client";

export interface NoticeProps {
  children: ComponentChildren;
  tone?: "info" | "warning";
  role?: "status" | "alert";
}

export function RequiredIndicator() {
  return <span aria-hidden="true" class="ml-1 text-red-600 after:content-['*']" />;
}

export type ButtonVariant =
  | "primary"
  | "primary-outline"
  | "secondary"
  | "danger"
  | "danger-outline"
  | "danger-text"
  | "dark"
  | "quiet"
  | "plain"
  | "text"
  | "tab";
export type ButtonSize = "standard" | "icon" | "compact-icon" | "full";

export type ButtonProps = Omit<ButtonHTMLAttributes, "class"> & {
  class?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
};

const buttonVariantClasses: Record<ButtonVariant, string> = {
  primary: "rounded-lg bg-brand-primary text-white hover:bg-brand-primary/90",
  "primary-outline":
    "rounded-lg border border-brand-primary bg-white text-brand-primary hover:bg-brand-primary/5",
  secondary: "rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
  danger: "rounded-lg bg-red-700 text-white hover:bg-red-800",
  "danger-outline": "rounded-lg border border-red-300 text-red-800 hover:bg-red-50",
  "danger-text": "text-slate-700 hover:text-red-800",
  dark: "rounded-lg bg-slate-800 text-white hover:bg-slate-900",
  quiet: "rounded-lg text-slate-700 hover:bg-slate-100",
  plain: "cursor-pointer rounded-full text-current",
  text: "text-slate-700 underline underline-offset-2 hover:text-slate-900",
  tab: "rounded-t-lg border-b-2 border-transparent text-slate-600 hover:text-slate-900 aria-selected:border-brand-primary aria-selected:text-brand-primary",
};

const buttonSizeClasses: Record<ButtonSize, string> = {
  standard: "min-h-11 px-4",
  icon: "min-h-10 w-10 p-2",
  "compact-icon": "min-h-6 w-6 p-1",
  full: "min-h-12 w-full px-5",
};

export function Button({
  variant = "primary",
  size = "standard",
  class: className = "",
  ...props
}: ButtonProps) {
  const interactionClasses = variant === "plain" ? "" : "transition-colors";
  const classes = `inline-flex items-center justify-center gap-2 font-semibold ${interactionClasses} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${buttonVariantClasses[variant]} ${buttonSizeClasses[size]} ${className}`;
  return <button class={classes} {...props} />;
}

export function Notice({ children, tone = "info", role = "status" }: NoticeProps) {
  const colors =
    tone === "warning"
      ? "border-orange-200 bg-orange-50 text-orange-950"
      : "border-slate-200 bg-slate-50 text-slate-700";

  return (
    <div class={`flex items-start gap-3 rounded-lg border p-4 leading-6 ${colors}`} role={role}>
      {tone === "warning" ? (
        <CircleAlert aria-hidden="true" class="mt-1 shrink-0" size={18} />
      ) : (
        <Info aria-hidden="true" class="mt-1 shrink-0" size={18} />
      )}
      {children}
    </div>
  );
}

export function ErrorNotice({ error }: { error: string | Error | null | undefined }) {
  return (
    <Notice tone="warning" role="alert">
      <ErrorContent error={error} />
    </Notice>
  );
}

export function PrimaryActionLink({
  href,
  children,
}: {
  href: string;
  children: ComponentChildren;
}) {
  return (
    <a
      class="inline-flex min-h-9 items-center rounded-lg bg-brand-primary px-4 font-semibold text-white no-underline hover:brightness-90"
      href={href}
    >
      {children}
    </a>
  );
}

export function ActionLink({ href, children }: { href: string; children: ComponentChildren }) {
  return (
    <a
      class="inline-flex min-h-9 items-center rounded-md border border-brand-primary px-3 font-semibold text-brand-primary no-underline hover:bg-slate-50"
      href={href}
    >
      {children}
    </a>
  );
}

export function SignOutForm({
  buttonClassName = "w-full justify-start",
}: {
  buttonClassName?: string;
} = {}) {
  const [error, setError] = useState<string | Error | null>(null);
  const queryClient = useQueryClient();
  const signOutMutation = useMutation({
    mutationFn: async () => {
      await fetchApiResponse(
        "/api/auth/sign-out",
        { method: "POST" },
        "Could not sign out. Please try again.",
      );
    },
    gcTime: 0,
    onSuccess: () => {
      queryClient.clear();
      window.location.reload();
    },
  });

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setError(null);
        try {
          await signOutMutation.mutateAsync();
        } catch (cause) {
          setError(cause instanceof Error ? cause : "Could not sign out. Please try again.");
        }
      }}
    >
      <Button
        disabled={signOutMutation.isPending}
        variant="quiet"
        size="standard"
        class={buttonClassName}
        type="submit"
      >
        <LogOut aria-hidden="true" class="mr-2 inline-block align-[-3px]" size={16} />
        Sign out
      </Button>
      {error && (
        <div class="mt-2 text-sm text-red-700" role="alert">
          <ErrorContent error={error} />
        </div>
      )}
    </form>
  );
}
