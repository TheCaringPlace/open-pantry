import type { JSX } from "preact";
import { useState } from "preact/hooks";
import { Notice, Button } from "@thecaringplace/open-pantry-ui";
import { userCreateSchema, type UserUpdateInput } from "@thecaringplace/open-pantry-contracts";
import { AccountProfileFields } from "./AccountProfileFields.js";
import { createUser } from "./api.js";

const emptyUser: UserUpdateInput = {
  name: "",
  email: "",
  status: "active",
  role: "",
  customFields: {},
};

export function CreateAccountPage() {
  const [user, setUser] = useState<UserUpdateInput>(emptyUser);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);

  function setField<K extends keyof UserUpdateInput>(key: K, value: UserUpdateInput[K]) {
    setUser((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: JSX.TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createUser(userCreateSchema.parse(user));
      setCreated(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create this user.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="max-w-4xl space-y-6">
      <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/users">
        ← All users
      </a>
      {created ? (
        <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <Notice>User created. A password setup email has been sent.</Notice>
          <a
            class="mt-4 inline-block font-semibold text-brand-primary hover:underline"
            href="/portal/users"
          >
            Return to users
          </a>
        </div>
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
              {error}
            </Notice>
          )}
          <Button variant="primary" disabled={busy} type="submit">
            {busy ? "Creating…" : "Create user"}
          </Button>
        </form>
      )}
    </section>
  );
}
