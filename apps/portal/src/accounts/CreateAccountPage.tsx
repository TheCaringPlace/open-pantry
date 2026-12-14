import { AdminCard } from "../components/AdminCard.js";
import type { TargetedEvent } from "preact";
import { useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { createUser } from "./api.js";
import { AccountProfileFields } from "./AccountProfileFields.js";
import type { UserCreateInput } from "@thecaringplace/open-pantry-contracts";

const emptyUser: UserCreateInput = {
  name: "",
  email: "",
  status: "active",
  role: "",
  colorMode: "system",
  customFields: {},
};

export function CreateAccountPage() {
  const [user, setUser] = useState<UserCreateInput>(emptyUser);
  const [error, setError] = useState<string | Error | null>(null);
  const [created, setCreated] = useState(false);
  const queryClient = useQueryClient();
  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accounts"] }),
  });

  function setField<K extends keyof UserCreateInput>(key: K, value: UserCreateInput[K]) {
    setUser((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setError(null);
    try {
      await createMutation.mutateAsync(user);
      setCreated(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to create this user.");
    }
  }

  return (
    <section class="max-w-4xl space-y-6">
      <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/users">
        ← All users
      </a>
      {created ? (
        <AdminCard>
          <Notice>User created. A password setup email has been sent.</Notice>
          <a
            class="mt-4 inline-block font-semibold text-brand-primary hover:underline"
            href="/portal/users"
          >
            Return to users
          </a>
        </AdminCard>
      ) : (
        <form
          class="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <div>
            <h1 class="text-xl font-semibold text-slate-900">Create user</h1>
            <p class="mt-1 text-sm text-slate-600">
              Enter the user profile. They’ll receive an email to set their password.
            </p>
          </div>
          <AccountProfileFields profile={user} setProfile={setField} />
          <p class="text-sm text-slate-600">
            A one-time setup link will be sent to the email address above.
          </p>
          {error && (
            <Notice tone="warning" role="alert">
              <ErrorContent error={error} />
            </Notice>
          )}
          <Button variant="primary" disabled={createMutation.isPending} type="submit">
            {createMutation.isPending ? "Creating…" : "Create user"}
          </Button>
        </form>
      )}
    </section>
  );
}
