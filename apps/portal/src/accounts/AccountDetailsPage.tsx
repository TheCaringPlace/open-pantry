import { AdminCard } from "../components/AdminCard.js";
import type { TargetedEvent } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { route } from "preact-router";
import { Notice, PasswordChangeForm, Button } from "@thecaringplace/open-pantry-ui";
import type { User, UserCreateInput } from "@thecaringplace/open-pantry-contracts";
import { AccountProfileFields } from "./AccountProfileFields.js";
import { banUser, deleteUsers, getUser, unbanUser, updateUser } from "./api.js";
import { AuditMetadata } from "../components/AuditMetadata.js";
import { DangerZone } from "../components/DangerZone.js";
import { associateUserWithPerson, getPersonForUser, listPeopleNames } from "../people/api.js";
import { toLocalDateTimeInput } from "../shared/date-time.js";
import { useRecentItem } from "../home/useRecentItem.js";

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
  canManageUsers = false,
  currentUserId,
  onUpdated,
}: {
  accountId: string;
  canManageUsers?: boolean;
  currentUserId: string;
  onUpdated?: () => void;
}) {
  useRecentItem(
    accountId === currentUserId
      ? { type: "page", link: "/portal/profile" }
      : {
          type: "user",
          id: accountId,
          link: `/portal/users/${encodeURIComponent(accountId)}`,
        },
  );
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserCreateInput | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [personNames, setVolunteerNames] = useState<Array<{ id: string; name: string }>>([]);
  const [linkedVolunteerId, setLinkedVolunteerId] = useState("");
  const [banReason, setBanReason] = useState("");
  const [banExpires, setBanExpires] = useState("");

  const loadUser = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const loaded = await getUser(accountId);
      setUser(loaded);
      setProfile(profileFromUser(loaded));
      setBanReason(loaded.banReason ?? "");
      setBanExpires(toLocalDateTimeInput(loaded.banExpires ?? ""));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load this user.");
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  useEffect(() => {
    let active = true;
    if (canManageUsers) {
      void Promise.all([getPersonForUser(accountId), listPeopleNames("volunteer")])
        .then(([volunteer, names]) => {
          if (active) {
            setLinkedVolunteerId(volunteer?.id ?? "");
            setVolunteerNames(names);
          }
          return true;
        })
        .catch((reason: unknown) => {
          if (active) {
            setError(
              reason instanceof Error ? reason.message : "Unable to load volunteer association.",
            );
          }
          return true;
        });
    }
    return () => {
      active = false;
    };
  }, [accountId, canManageUsers]);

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
      await updateUser(accountId, profile);
      setNotice("User updated.");
      onUpdated?.();
      await loadUser();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update this user.");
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
      await deleteUsers([user.id]);
      route("/portal/users");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete this user.");
      setBusy(false);
    }
  }

  async function saveVolunteerAssociation() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await associateUserWithPerson(accountId, linkedVolunteerId || null);
      setNotice("Volunteer association updated.");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to update volunteer association.",
      );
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
      const updated = await banUser(user.id, {
        banReason: banReason.trim() || null,
        banExpires: banExpiresIso,
      });
      setUser(updated);
      setNotice("User banned.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to ban this user.");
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
      const updated = await unbanUser(user.id);
      setUser(updated);
      setBanReason("");
      setBanExpires("");
      setNotice("User unbanned.");
      onUpdated?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to unban this user.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="max-w-4xl space-y-6">
      {accountId !== currentUserId && (
        <a class="text-sm font-semibold text-brand-primary hover:underline" href="/portal/users">
          ← All users
        </a>
      )}
      {error && (
        <Notice tone="warning" role="alert">
          {error}
        </Notice>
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
            {canManageUsers && (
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
                <label class="block max-w-xl space-y-1.5 text-sm font-medium">
                  <span>Linked volunteer</span>
                  <select
                    class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                    value={linkedVolunteerId}
                    onChange={(event) => setLinkedVolunteerId(event.currentTarget.value)}
                  >
                    <option value="">No volunteer linked</option>
                    {personNames.map((volunteer) => (
                      <option key={volunteer.id} value={volunteer.id}>
                        {volunteer.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  variant="secondary"
                  disabled={busy}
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
