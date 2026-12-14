import { useCallback, useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { Plus } from "lucide-preact";
import {
  ErrorContent,
  ActionLink,
  Notice,
  PrimaryActionLink,
  Button,
} from "@thecaringplace/open-pantry-ui";
import { userSchema, type User } from "@thecaringplace/open-pantry-contracts";
import { AdvancedFilters } from "../components/AdvancedFilters.js";
import { deleteUsers, displayRole, listUsersPage } from "./api.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { PagedDataError } from "../components/PagedDataError.js";
import { SearchField } from "../components/SearchField.js";
import { Table, TableHead, TH } from "../components/Table.js";
import { DataExportButton } from "../components/DataExportButton.js";
import { getSchemaExportColumns } from "../shared/table-csv.js";
import { useAdvancedFilterFields } from "../components/useAdvancedFilterFields.js";
import { usePagedData } from "../components/usePagedData.js";
import { PageHeading } from "../components/PageHeading.js";

interface UserRowProps {
  user: User;
  currentUserId: string;
  selected: boolean;
  onSelectionChange: (selected: boolean) => void;
}

function UserRow({ user, currentUserId, selected, onSelectionChange }: UserRowProps) {
  const isCurrentUser = user.id === currentUserId;
  const userPath = isCurrentUser
    ? "/portal/profile"
    : `/portal/users/${encodeURIComponent(user.id)}`;
  const name = userName(user);

  return (
    <tr class="hover:bg-slate-50">
      <td class="px-4 py-4">
        <input
          aria-label={`Select ${name}`}
          checked={selected}
          disabled={isCurrentUser}
          onChange={(event) => onSelectionChange(event.currentTarget.checked)}
          type="checkbox"
        />
      </td>
      <td class="px-4 py-4">
        <a
          class="font-semibold text-brand-primary underline-offset-2 hover:underline"
          href={userPath}
        >
          {name}
        </a>
        {user.email && <p class="mt-1 text-slate-600">{user.email}</p>}
        <p class="mt-1 text-xs text-slate-500">
          {user.emailVerified ? "Email verified" : "Email not verified"}
        </p>
        {isCurrentUser && <span class="mt-1 block text-xs text-slate-500">Your account</span>}
      </td>
      <td class="px-4 py-4">
        <span class="rounded-full bg-brand-primary/10 px-2.5 py-1 text-xs font-medium text-brand-secondary">
          {displayRole(user.role)}
        </span>
      </td>
      <td class="px-4 py-4">
        <span
          class={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${(() => {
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
      </td>
      <td class="px-4 py-4 text-right">
        <ActionLink href={userPath}>Manage</ActionLink>
      </td>
    </tr>
  );
}

export function AccountsPage({
  canManageOperations,
  currentUserId,
}: {
  canManageOperations: boolean;
  currentUserId: string;
}) {
  const { fields: filterFields } = useAdvancedFilterFields("user");
  const loadPage = useCallback(
    (query: Parameters<typeof listUsersPage>[0]) => listUsersPage(query),
    [],
  );
  const {
    items: users,
    search,
    setSearch,
    filters,
    setFilters,
    page,
    hasPrevious,
    hasNext,
    previous,
    next,
    loading,
    error: pageError,
    reload,
    loadAll,
  } = usePagedData<User>(["accounts"], loadPage);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: deleteUsers,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accounts"] }),
  });

  const selectableUsers = users.filter((user) => user.id !== currentUserId);
  const allSelected =
    selectableUsers.length > 0 && selectableUsers.every((user) => selectedIds.includes(user.id));

  async function handleBulkDelete() {
    if (selectedIds.length === 0 || deleteMutation.isPending) {
      return;
    }
    if (
      !window.confirm(
        `Permanently delete ${selectedIds.length} selected user(s)? This cannot be undone.`,
      )
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const deleted = await deleteMutation.mutateAsync(selectedIds);
      setSelectedIds([]);
      setNotice(`${deleted.length} user(s) deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to delete selected users.");
    }
  }

  return (
    <>
      <PageHeading
        title="Users"
        action={
          <div class="flex items-center gap-2">
            <PrimaryActionLink href="/portal/users/new">
              <Plus aria-hidden="true" class="mr-2" size={18} />
              Create user
            </PrimaryActionLink>
            <DataExportButton
              canManageOperations={canManageOperations}
              columns={getSchemaExportColumns<User>(userSchema, filterFields)}
              disabled={loading || users.length === 0}
              filename="users"
              loadRows={loadAll}
            />
          </div>
        }
      />
      <section aria-label="Users list" class="space-y-5">
        {pageError && <PagedDataError error={pageError} onRetry={reload} />}
        {error && (
          <Notice tone="warning" role="alert">
            <ErrorContent error={error} />
          </Notice>
        )}
        {notice && <Notice>{notice}</Notice>}
        {selectedIds.length > 0 && (
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3">
            <p class="text-sm font-medium text-red-950">{selectedIds.length} user(s) selected</p>
            <Button
              variant="danger"
              disabled={deleteMutation.isPending}
              onClick={() => void handleBulkDelete()}
              type="button"
            >
              {deleteMutation.isPending ? "Deleting…" : "Delete selected"}
            </Button>
          </div>
        )}
        <AdvancedFilters
          searchControl={
            <SearchField
              label="users"
              onSearchChange={setSearch}
              search={search}
              disabled={loading}
            />
          }
          fields={filterFields}
          filters={filters}
          onApply={setFilters}
          disabled={loading}
        />
        <Table loading={loading}>
          <TableHead>
            <tr>
              <th class="w-12 px-4 py-3">
                <input
                  aria-label="Select all users except your own"
                  checked={allSelected}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelectedIds((ids) =>
                      checked
                        ? [...new Set([...ids, ...selectableUsers.map((user) => user.id)])]
                        : ids.filter((id) => !selectableUsers.some((user) => user.id === id)),
                    );
                  }}
                  type="checkbox"
                />
              </th>
              <TH>User</TH>
              <TH>Role</TH>
              <TH>Status</TH>
              <TH class="text-right">Actions</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={5}>
                  Loading users…
                </td>
              </tr>
            )}
            {!loading && !pageError && users.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={5}>
                  No users have been created.
                </td>
              </tr>
            )}
            {users.length > 0 &&
              users.map((user) => (
                <UserRow
                  user={user}
                  currentUserId={currentUserId}
                  key={user.id}
                  onSelectionChange={(selected) =>
                    setSelectedIds((ids) =>
                      selected ? [...ids, user.id] : ids.filter((id) => id !== user.id),
                    )
                  }
                  selected={selectedIds.includes(user.id)}
                />
              ))}
          </tbody>
        </Table>
        <PaginationControls
          loading={loading}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
          onPrevious={previous}
          onNext={next}
          page={page}
        />
      </section>
    </>
  );
}

function userName(user: User): string {
  return user.name || user.email || "Unnamed user";
}
