import type { TargetedEvent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  type AccessPermission,
  type RoleAccessSettings,
} from "@thecaringplace/open-pantry-contracts";
import { ErrorContent, Notice, Button } from "@thecaringplace/open-pantry-ui";
import { Info, Plus, Trash2 } from "lucide-preact";
import { getRoleAccess, updateRoleAccess } from "./api.js";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";

const permissions: { id: AccessPermission; label: string; description: string }[] = [
  {
    id: "readContent",
    label: "Read content",
    description:
      "Read people, household-member details, visits, facilities, service types, and your own time entries. User access is limited to names and IDs.",
  },
  {
    id: "writeContent",
    label: "Write content",
    description:
      "Create and edit people, household-member, and visit records, including your own time entries. User access remains limited to names and IDs; other users' time entries require user management access. Facility and service changes require operations management.",
  },
  {
    id: "manageOperations",
    label: "Operations management",
    description:
      "Create and edit facilities, service types, and service categories; generate facility time-tracker setup codes.",
  },
  {
    id: "manageFundraising",
    label: "Fundraising",
    description: "Manage fundraising campaigns, donations, and donation type settings.",
  },
  {
    id: "manageUsers",
    label: "User management",
    description: "View and modify user profiles and roles.",
  },
  {
    id: "manageSettings",
    label: "Settings management",
    description: "View and modify system settings such as branding and form configuration.",
  },
  {
    id: "viewReports",
    label: "Service reports",
    description:
      "View and export service, visit, household-member, volunteer, and operations reports.",
  },
  {
    id: "manageFinancials",
    label: "Financials",
    description:
      "Access financial budgets and imported income and expense summaries; create and update annual budgets and import monthly financial summaries.",
  },
];

export function RoleAccessPage() {
  useRecentItem({ type: "page", link: "/portal/role-access" });
  const [settings, setSettings] = useState<RoleAccessSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ["role-access"], queryFn: getRoleAccess });
  const saveMutation = useMutation({
    mutationFn: updateRoleAccess,
    onSuccess: async (saved) => {
      queryClient.setQueryData(["role-access"], saved);
      await queryClient.invalidateQueries({ queryKey: ["role-access"] });
    },
  });

  useEffect(() => {
    if (settings === null && settingsQuery.data) {
      setSettings(settingsQuery.data);
    }
    if (settingsQuery.isError) {
      setError(
        settingsQuery.error instanceof Error
          ? settingsQuery.error
          : "Unable to load role access settings.",
      );
    }
    setLoading(settingsQuery.isPending);
  }, [
    settings,
    settingsQuery.data,
    settingsQuery.error,
    settingsQuery.isError,
    settingsQuery.isPending,
  ]);

  function updatePermission(roleId: string, permission: AccessPermission, enabled: boolean) {
    setSettings(
      (current) =>
        current && {
          roles: current.roles.map((role) =>
            role.id !== roleId
              ? role
              : {
                  ...role,
                  permissions: enabled
                    ? [...role.permissions, permission]
                    : role.permissions.filter((item) => item !== permission),
                },
          ),
        },
    );
  }

  function addRole(event: TargetedEvent<HTMLFormElement, SubmitEvent>) {
    event.preventDefault();
    const label = newRoleLabel.trim();
    const id = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (
      !settings ||
      !label ||
      !id ||
      id === "admin" ||
      settings.roles.some((role) => role.id === id)
    ) {
      setError("Enter a unique, non-reserved role name using letters and numbers.");
      return;
    }
    setSettings({ roles: [...settings.roles, { id, label, permissions: [] }] });
    setNewRoleLabel("");
    setError(null);
  }

  async function save() {
    if (!settings) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveMutation.mutateAsync(settings);
      setSettings(saved);
      setNotice("Role access settings saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to save role access settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section class="space-y-6">
      <PageHeading title="Roles & permissions" />
      <p class="-mt-4 text-sm text-slate-600">
        Add or remove roles and map the user role field to permissions. Time tracker access and
        read/write access to the user's own profile are always included. Admin is built in and
        always has every permission; it is not configured here.
      </p>
      {error && (
        <Notice tone="warning" role="alert">
          <ErrorContent error={error} />
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}
      {loading ? (
        <p class="text-slate-500">Loading role access…</p>
      ) : (
        settings && (
          <div class="space-y-5">
            {settings.roles
              .filter((role) => role.id !== "admin")
              .map((role) => {
                return (
                  <AdminCard class="space-y-4" key={role.id}>
                    <div class="flex items-center justify-between gap-3">
                      <div>
                        <h2 class="text-lg font-semibold text-slate-900">{role.label}</h2>
                      </div>
                      <Button
                        variant="danger-outline"
                        size="icon"
                        aria-label={`Remove ${role.label} role`}
                        onClick={() =>
                          setSettings({
                            roles: settings.roles.filter((item) => item.id !== role.id),
                          })
                        }
                        type="button"
                      >
                        <Trash2 aria-hidden="true" size={18} />
                      </Button>
                    </div>
                    <fieldset class="grid gap-3 sm:grid-cols-2">
                      <legend class="sr-only">Permissions for {role.label}</legend>
                      {permissions.map((permission) => {
                        const inputId = `role-${role.id}-${permission.id}`;
                        return (
                          <div
                            class="flex items-start gap-3 rounded-lg border border-slate-200 p-3"
                            key={permission.id}
                          >
                            <input
                              checked={role.permissions.includes(permission.id)}
                              class="mt-1"
                              id={inputId}
                              onChange={(event) =>
                                updatePermission(
                                  role.id,
                                  permission.id,
                                  event.currentTarget.checked,
                                )
                              }
                              type="checkbox"
                            />
                            <div class="min-w-0 flex-1">
                              <div class="flex items-center gap-2">
                                <label class="font-semibold" for={inputId}>
                                  {permission.label}
                                </label>
                                <span class="group relative inline-flex shrink-0">
                                  <button
                                    aria-label={`Information about ${permission.label}`}
                                    aria-describedby={`${inputId}-info`}
                                    class="flex size-6 items-center justify-center rounded-full text-slate-500 outline-offset-2 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
                                    type="button"
                                  >
                                    <Info aria-hidden="true" size={16} />
                                  </button>
                                  <span
                                    class="invisible absolute left-0 top-full z-20 mt-2 w-64 max-w-[calc(100vw-4rem)] rounded-lg border border-slate-200 bg-white p-3 text-sm font-normal leading-5 text-slate-700 opacity-0 shadow-lg group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
                                    id={`${inputId}-info`}
                                    role="tooltip"
                                  >
                                    {permission.description}
                                  </span>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </fieldset>
                  </AdminCard>
                );
              })}
            <AdminCard>
              <form class="flex flex-wrap gap-3" onSubmit={addRole}>
                <label class="sr-only" htmlFor="new-role-label">
                  New role name
                </label>
                <input
                  class="min-h-11 rounded-lg border border-slate-300 px-3"
                  id="new-role-label"
                  onInput={(event) => setNewRoleLabel(event.currentTarget.value)}
                  placeholder="New role name"
                  value={newRoleLabel}
                />
                <Button variant="secondary" size="icon" aria-label="Add role" type="submit">
                  <Plus aria-hidden="true" size={18} />
                </Button>
              </form>
            </AdminCard>
            <Button variant="primary" disabled={busy} onClick={() => void save()} type="button">
              {busy ? "Saving…" : "Save role access"}
            </Button>
          </div>
        )
      )}
    </section>
  );
}
