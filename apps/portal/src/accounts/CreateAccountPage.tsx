import { AdminCard } from "../components/AdminCard.js";
import type { TargetedEvent } from "preact";
import { useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { createUser } from "./api.js";
import { AccountProfileFields } from "./AccountProfileFields.js";
import type { UserCreateInput } from "@thecaringplace/open-pantry-contracts";
import type { EntitySelection } from "../components/EntityPicker.js";
import { VolunteerPicker, volunteerSelection } from "../components/VolunteerPicker.js";
import { associateUserWithPerson } from "../people/api.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

const emptyUser: UserCreateInput = {
  name: "",
  email: "",
  status: "active",
  role: "",
  colorMode: "system",
  customFields: {},
};

export function CreateAccountPage() {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const [user, setUser] = useState<UserCreateInput>(emptyUser);
  const [linkedVolunteer, setLinkedVolunteer] = useState<EntitySelection | null>(null);
  const [createdUserId, setCreatedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | Error | null>(null);
  const [created, setCreated] = useState(false);
  const queryClient = useQueryClient();
  const submitLabel = createdUserId ? "Save association" : "Create user";
  const createMutation = useMutation({
    mutationFn: async () => {
      const userId = createdUserId ?? (await createUser(user)).id;
      if (!createdUserId) {
        void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      }
      if (canManageOperations && (linkedVolunteer || createdUserId)) {
        try {
          const person = await associateUserWithPerson(userId, linkedVolunteer?.id ?? null);
          queryClient.setQueryData(["user-person-association", userId], person);
        } catch (reason) {
          setCreatedUserId(userId);
          throw reason;
        }
      }
    },
  });

  function setField<K extends keyof UserCreateInput>(key: K, value: UserCreateInput[K]) {
    setUser((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    if (createMutation.isPending || event.currentTarget.querySelector("dialog[open]")) {
      return;
    }
    setError(null);
    try {
      await createMutation.mutateAsync();
      setCreated(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save. Please try again.");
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
            <h1 class="text-xl font-semibold text-slate-900">
              {createdUserId ? "Link a volunteer record" : "Create user"}
            </h1>
            <p class="mt-1 text-sm text-slate-600">
              {createdUserId
                ? "The user was created and sent a password setup email. You can retry the volunteer association here."
                : "Enter the user profile. They’ll receive an email to set their password."}
            </p>
          </div>
          {!createdUserId && <AccountProfileFields profile={user} setProfile={setField} />}
          {canManageOperations && (
            <div class="max-w-xl space-y-1.5">
              <VolunteerPicker
                label="Volunteer"
                selected={linkedVolunteer}
                disabled={createMutation.isPending}
                onSelect={(volunteer) => setLinkedVolunteer(volunteerSelection(volunteer))}
                onClear={() => setLinkedVolunteer(null)}
              />
              <p class="text-sm text-slate-600">
                Optional. Linking a volunteer record lets this user update their volunteer profile
                and manage their own time entries.
              </p>
            </div>
          )}
          {error && (
            <Notice tone="warning" role="alert">
              <ErrorContent error={error} />
            </Notice>
          )}
          <Button variant="primary" disabled={createMutation.isPending} type="submit">
            {createMutation.isPending ? "Saving…" : submitLabel}
          </Button>
        </form>
      )}
    </section>
  );
}
