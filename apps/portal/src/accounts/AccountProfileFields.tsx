import type { UserCreateInput } from "@thecaringplace/open-pantry-contracts";
import { useEffect, useState } from "preact/hooks";
import { Notice, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import { ConfiguredCustomFields, ConfiguredFieldRenderer } from "../fields/ConfiguredFields.js";
import { useFormFields } from "../fields/useFormFields.js";
import { getRoleAccess } from "../role-access/api.js";
import type { RoleAccessSettings } from "@thecaringplace/open-pantry-contracts";

export function AccountProfileFields({
  profile,
  setProfile,
  emailDisabled = false,
}: {
  profile: UserCreateInput;
  setProfile: <K extends keyof UserCreateInput>(key: K, value: UserCreateInput[K]) => void;
  emailDisabled?: boolean;
}) {
  const { fields, fieldsByKey, loading, error } = useFormFields("user");
  const [roleAccess, setRoleAccess] = useState<RoleAccessSettings | null>(null);
  useEffect(() => {
    void getRoleAccess()
      .then(setRoleAccess)
      .catch(() => setRoleAccess(null));
  }, []);
  const visibleCustomFields = fields.some((field) => field.isCustom && field.isVisible);

  return (
    <div class="space-y-5">
      {error && (
        <Notice role="alert" tone="warning">
          {error}
        </Notice>
      )}
      {!error && loading && <p class="text-sm text-slate-500">Loading profile fields…</p>}
      {!error && !loading && (
        <div class="space-y-6">
          <section aria-label="User information" class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">User information</h2>
            <div class="max-w-xl">
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("name")}
                value={profile.name}
                onChange={(value) => setProfile("name", typeof value === "string" ? value : "")}
              />
            </div>
            <ConfiguredFieldRenderer
              disabled={emailDisabled}
              field={fieldsByKey.get("email")}
              value={profile.email}
              onChange={(value) => setProfile("email", typeof value === "string" ? value : "")}
            />
          </section>
          <section aria-label="Account access" class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">Account access</h2>
            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block space-y-2 font-medium">
                <span>
                  {fieldsByKey.get("role")?.label ?? "Role"}
                  <RequiredIndicator />
                </span>
                <select
                  class="min-h-11 w-full rounded-lg border border-slate-300 px-3"
                  disabled={emailDisabled}
                  onChange={(event) => setProfile("role", event.currentTarget.value)}
                  required
                  value={profile.role}
                >
                  <option value="">Select a role</option>
                  <option value="admin">Admin</option>
                  {roleAccess?.roles
                    .filter((role) => role.id !== "admin")
                    .map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.label}
                      </option>
                    ))}
                </select>
              </label>
              <ConfiguredFieldRenderer
                field={fieldsByKey.get("status")}
                value={profile.status ?? "active"}
                onChange={(value) =>
                  setProfile("status", typeof value === "string" ? value : profile.status)
                }
              />
            </div>
          </section>
          <section aria-label="Appearance" class="space-y-3">
            <h2 class="text-lg font-semibold text-slate-900">Appearance</h2>
            <label class="block max-w-sm space-y-2 font-medium">
              <span>Color mode</span>
              <select
                class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setProfile(
                    "colorMode",
                    value === "light" || value === "dark" || value === "system" ? value : "system",
                  );
                }}
                value={profile.colorMode ?? "system"}
              >
                <option value="system">Use system setting</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
              <span class="block text-sm font-normal text-slate-600">
                System mode follows this device’s appearance setting.
              </span>
            </label>
          </section>
          {visibleCustomFields && (
            <section aria-label="Additional fields" class="space-y-3">
              <h2 class="text-lg font-semibold text-slate-900">Additional fields</h2>
              <div class="grid gap-3 sm:grid-cols-2">
                <ConfiguredCustomFields
                  fields={fields}
                  values={profile.customFields ?? {}}
                  onChange={(customFields) => setProfile("customFields", customFields)}
                />
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
