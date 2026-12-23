import { AdminCard } from "../components/AdminCard.js";
import type { TargetedEvent } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { route } from "preact-router";
import {
  Notice,
  PasswordChangeForm,
  Button,
  toLocalDateTimeInput,
  ErrorNotice,
} from "@thecaringplace/open-pantry-ui";
import type { User, UserCreateInput } from "@thecaringplace/open-pantry-contracts";
import { AccountProfileFields } from "./AccountProfileFields.js";
import { banUser, deleteUsers, getUser, resendInvite, unbanUser, updateUser } from "./api.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { associateUserWithPerson, getPersonForUser } from "../people/api.js";
import type { EntitySelection } from "../components/EntityPicker.js";
import { VolunteerPicker, volunteerSelection } from "../components/VolunteerPicker.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

function profileFromUser(user: User): UserCreateInput {
  return {
    name: user.name,
    email: user.email,
    status: user.status,
    role: user.role,
    colorMode: user.colorMode,
    customFields: user.customFields,
  };
}

function userName(user: User): string {
  return user.name || user.email || "Unnamed user";
}

export function AccountDetailsPage({
  accountId,
  onUpdated,
}: {
  accountId: string;
  onUpdated?: () => void;
}) {
  const { user: authenticatedUser, hasPermission } = usePortalAuth();
  const currentUserId = authenticatedUser.id;
  const canManageOperations = hasPermission("manageOperations");
  const canManageUsers = hasPermission("manageUsers");
  useRecentItem(
    accountId === currentUserId
      ? { type: "page", link: "/me" }
      : {
          type: "user",
          id: accountId,
          link: `/users/${encodeURIComponent(accountId)}`,
        },
  );
  const [profile, setProfile] = useState<UserCreateInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const userQuery = useQuery({
    queryKey: ["accounts", accountId],
    queryFn: () => getUser(accountId),
  });
  const user = userQuery.data ?? null;
  const canLinkVolunteer = canManageUsers && canManageOperations;
  const associationQuery = useQuery({
    queryKey: ["user-person-association", accountId],
    queryFn: () => getPersonForUser(accountId),
    enabled: canLinkVolunteer,
  });
  const initializedForRef = useRef<string | null>(null);
  const [linkedVolunteer, setLinkedVolunteer] = useState<EntitySelection | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banExpires, setBanExpires] = useState("");

  useEffect(() => {
    if (user && initializedForRef.current !== accountId) {
      initializedForRef.current = accountId;
      setProfile(profileFromUser(user));
      setBanReason(user.banReason ?? "");
      setBanExpires(toLocalDateTimeInput(user.banExpires ?? ""));
    }
  }, [accountId, user]);

  useEffect(() => {
    setLinkedVolunteer(associationQuery.data ? volunteerSelection(associationQuery.data) : null);
  }, [accountId, associationQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (input: UserCreateInput) => updateUser(accountId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(["accounts", accountId], updated);
      setProfile(profileFromUser(updated));
    },
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteUsers([accountId]),
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["accounts"] }),
  });
  const associationMutation = useMutation({
    mutationFn: (personId: string | null) => associateUserWithPerson(accountId, personId),
    onSuccess: (person) => {
      queryClient.setQueryData(["user-person-association", accountId], person);
    },
  });
  const banMutation = useMutation({
    mutationFn: ({ reason, expires }: { reason: string | null; expires: string | null }) =>
      banUser(accountId, { banReason: reason, banExpires: expires }),
    onSuccess: (updated) => queryClient.setQueryData(["accounts", accountId], updated),
  });
  const unbanMutation = useMutation({
    mutationFn: () => unbanUser(accountId),
    onSuccess: (updated) => queryClient.setQueryData(["accounts", accountId], updated),
  });
  const resendInviteMutation = useMutation({
    mutationFn: () => resendInvite(accountId),
    onSuccess: (updated) => queryClient.setQueryData(["accounts", accountId], updated),
  });
  const loading = userQuery.isLoading;
  const queryError = userQuery.error ?? associationQuery.error;

  function setField<K extends keyof UserCreateInput>(key: K, value: UserCreateInput[K]) {
    setProfile((current) => (current ? { ...current, [key]: value } : current));
  }

  async function handleSave(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    if (!profile) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveMutation.mutateAsync(profile);
      setNotice("User updated.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to update this user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!user || user.id === currentUserId) {
      return;
    }
    if (!window.confirm(`Permanently delete the user ${userName(user)}? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync();
      route("/users");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete this user.");
      setBusy(false);
    }
  }

  async function saveVolunteerAssociation() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await associationMutation.mutateAsync(linkedVolunteer?.id ?? null);
      setNotice("Volunteer association updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to update volunteer association.");
    } finally {
      setBusy(false);
    }
  }

  async function handleBan() {
    if (!user || busy) {
      return;
    }
    let banExpiresIso: string | null = null;
    if (banExpires) {
      const expiry = new Date(banExpires);
      if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now()) {
        setError("Enter a future ban expiry or leave it blank for a permanent ban.");
        setNotice(null);
        return;
      }
      banExpiresIso = expiry.toISOString();
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await banMutation.mutateAsync({
        reason: banReason.trim() || null,
        expires: banExpiresIso,
      });
      setNotice("User banned.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to ban this user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUnban() {
    if (!user || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await unbanMutation.mutateAsync();
      setBanReason("");
      setBanExpires("");
      setNotice("User unbanned.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to unban this user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResendInvite() {
    if (!user || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await resendInviteMutation.mutateAsync();
      setNotice("Invitation email sent.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to resend the invitation.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="max-w-4xl space-y-6">
      {accountId !== currentUserId && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/users">
          ← All users
        </a>
      )}
      {(error || queryError) && (
        <ErrorNotice
          error={
            error ?? (queryError instanceof Error ? queryError : "Unable to load account details.")
          }
        />
      )}
      {notice && <Notice>{notice}</Notice>}
      {loading && <p class="text-slate-500">Loading user…</p>}
      {!loading && user && profile && (
        <>
          <div class="flex flex-wrap items-start justify-between gap-4">
            <h1 class="text-xl font-semibold text-slate-900">{userName(user)}</h1>
            <span
              class={`rounded-full px-2.5 py-1 text-xs font-semibold ${(() => {
                if (user.banned) {
                  return "bg-red-100 text-red-800";
                }
                if (user.status === "active") {
                  return "bg-green-50 text-green-800";
                }
                if (user.status === "pending_invitation") {
                  return "bg-amber-100 text-amber-800";
                }
                return "bg-slate-100 text-slate-700";
              })()}`}
            >
              {(() => {
                if (user.banned) {
                  return "Banned";
                }
                if (user.status === "active") {
                  return "Active";
                }
                if (user.status === "pending_invitation") {
                  return "Pending invitation";
                }
                return "Inactive";
              })()}
            </span>
          </div>
          <p class="-mt-4 text-sm text-slate-600">
            {user.emailVerified ? "Email verified" : "Email not verified"}
          </p>
          <div class="space-y-6">
            <form
              class="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"
              onSubmit={(event) => void handleSave(event)}
            >
              <AccountProfileFields
                profile={profile}
                setProfile={setField}
                emailDisabled={user.id === currentUserId}
              />
              <div class="flex flex-wrap gap-3">
                <Button variant="primary" disabled={busy} type="submit">
                  {busy ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
            {canManageUsers && user.id !== currentUserId && (
              <section
                aria-labelledby="user-ban-heading"
                class="space-y-4 rounded-xl border border-red-200 bg-red-50 p-5 shadow-sm sm:p-7"
              >
                <div>
                  <h2 class="text-lg font-semibold text-slate-900" id="user-ban-heading">
                    Account access
                  </h2>
                  <p class="mt-1 text-sm text-slate-700">
                    Banning prevents sign-in and revokes existing browser sessions. An empty expiry
                    means the ban does not expire automatically.
                  </p>
                </div>
                {user.banned ? (
                  <>
                    <p class="text-sm text-slate-700">
                      {user.banReason ? `Reason: ${user.banReason}` : "No reason provided."}
                      {user.banExpires && ` Expires ${new Date(user.banExpires).toLocaleString()}.`}
                    </p>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleUnban()}
                      type="button"
                    >
                      Unban user
                    </Button>
                  </>
                ) : (
                  <>
                    {user.status === "pending_invitation" && (
                      <div class="space-y-2">
                        <p class="text-sm text-slate-700">
                          This account cannot sign in until the user sets a password with the
                          invitation email.
                        </p>
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => void handleResendInvite()}
                          type="button"
                        >
                          Resend invitation
                        </Button>
                      </div>
                    )}
                    <label class="block max-w-xl space-y-1.5 text-sm font-medium">
                      <span>Ban reason (optional)</span>
                      <textarea
                        class="min-h-20 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                        maxLength={1000}
                        value={banReason}
                        onInput={(event) => setBanReason(event.currentTarget.value)}
                      />
                    </label>
                    <label class="block max-w-xl space-y-1.5 text-sm font-medium">
                      <span>Ban expires (optional)</span>
                      <input
                        class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                        type="datetime-local"
                        value={banExpires}
                        onInput={(event) => setBanExpires(event.currentTarget.value)}
                      />
                    </label>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() => void handleBan()}
                      type="button"
                    >
                      Ban user
                    </Button>
                  </>
                )}
              </section>
            )}
            {canLinkVolunteer && (
              <section
                aria-labelledby="volunteer-link-heading"
                class="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-5 shadow-sm sm:p-7"
              >
                <div>
                  <h2 class="text-lg font-semibold text-slate-900" id="volunteer-link-heading">
                    Volunteer record
                  </h2>
                  <p class="mt-1 text-sm text-slate-700">
                    Linking a volunteer record lets this user update their volunteer profile and
                    manage their own time entries. A volunteer record can be linked to only one
                    user.
                  </p>
                </div>
                <div class="max-w-xl">
                  <VolunteerPicker
                    label="Volunteer"
                    selected={linkedVolunteer}
                    disabled={busy || associationQuery.data === undefined}
                    onSelect={(volunteer) => setLinkedVolunteer(volunteerSelection(volunteer))}
                    onClear={() => setLinkedVolunteer(null)}
                  />
                </div>
                <Button
                  variant="secondary"
                  disabled={busy || associationQuery.data === undefined}
                  onClick={() => void saveVolunteerAssociation()}
                  type="button"
                >
                  Save association
                </Button>
              </section>
            )}
            <AuditMetadata audit={user} />
            {user.id !== currentUserId && (
              <DangerZone
                buttonLabel="Delete user"
                className="max-w-4xl"
                description="This permanently deletes the user's account."
                disabled={busy}
                onDelete={() => void handleDelete()}
              />
            )}
            {user.id === currentUserId && (
              <AdminCard aria-labelledby="security-heading">
                <h2 class="mb-4 text-lg font-semibold text-slate-900" id="security-heading">
                  Security
                </h2>
                <PasswordChangeForm />
              </AdminCard>
            )}
          </div>
        </>
      )}
    </section>
  );
}
