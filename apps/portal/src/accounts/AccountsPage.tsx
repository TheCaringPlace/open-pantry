import { useCallback, useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { Plus } from "lucide-preact";
import {
  MenuItemLink,
  Notice,
  PrimaryActionLink,
  ErrorNotice,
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
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import {
  SelectableTableRow,
  TableSelectionBar,
  TableSelectionCell,
  TableSelectionHeaderCell,
  TableSelectionMenu,
  useTableSelection,
} from "../components/table-selection.js";

interface UserRowProps {
  user: User;
  selected: boolean;
  selectable: boolean;
  onSelectionChange: (selected: boolean) => void;
}

function UserRow({ user, selected, selectable, onSelectionChange }: UserRowProps) {
  const currentUserId = usePortalAuth().user.id;
  const isCurrentUser = user.id === currentUserId;
  const userPath = isCurrentUser
    ? "/portal/profile"
    : `/portal/users/${encodeURIComponent(user.id)}`;
  const name = userName(user);

  return (
    <SelectableTableRow
      selected={selected}
      selectable={selectable}
      onSelectionChange={onSelectionChange}
    >
      <TableSelectionCell
        checked={selected}
        disabled={!selectable}
        label={`Select ${name}`}
        onChange={onSelectionChange}
      />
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
    </SelectableTableRow>
  );
}

export function AccountsPage() {
  const currentUserId = usePortalAuth().user.id;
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
  const selection = useTableSelection<User>();
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const deleteMutation = useMutation({
    mutationFn: deleteUsers,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accounts"] }),
  });

  const selectedIds = selection.selectedItems.map(({ id }) => id);
  const selectedUser =
    selection.selectedItems.length === 1 ? selection.selectedItems[0] : undefined;
  const isSelectable = (user: User) => user.id !== currentUserId;
  const selectableUsers = users.filter(isSelectable);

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
      selection.clearSelection();
      setNotice(`${deleted.length} ${deleted.length === 1 ? "user" : "users"} deleted.`);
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
        {error && <ErrorNotice error={error} />}
        {notice && <Notice>{notice}</Notice>}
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
        {selection.selectedItems.length > 0 && (
          <TableSelectionBar
            count={selection.selectedItems.length}
            singularLabel="user"
            pluralLabel="users"
            onClear={() => {
              selection.clearSelection();
              setError(null);
              setNotice(null);
            }}
          >
            <TableSelectionMenu
              selectedCount={selection.selectedItems.length}
              singleItemActions={
                selectedUser ? (
                  <MenuItemLink
                    href={
                      selectedUser.id === currentUserId
                        ? "/portal/profile"
                        : `/portal/users/${encodeURIComponent(selectedUser.id)}`
                    }
                  >
                    Manage
                  </MenuItemLink>
                ) : undefined
              }
              canDelete
              isDeleting={deleteMutation.isPending}
              onDelete={() => void handleBulkDelete()}
            />
          </TableSelectionBar>
        )}
        <Table loading={loading}>
          <TableHead>
            <tr>
              <TableSelectionHeaderCell
                checked={selection.isPageSelected(users, isSelectable)}
                disabled={loading || selectableUsers.length === 0}
                label="Select all users except your own"
                onChange={(checked) => selection.updatePageSelection(users, checked, isSelectable)}
              />
              <TH>User</TH>
              <TH>Role</TH>
              <TH>Status</TH>
            </tr>
          </TableHead>
          <tbody class="divide-y divide-slate-200">
            {loading && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  Loading users…
                </td>
              </tr>
            )}
            {!loading && !pageError && users.length === 0 && (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={4}>
                  No users have been created.
                </td>
              </tr>
            )}
            {users.length > 0 &&
              users.map((user) => (
                <UserRow
                  user={user}
                  key={user.id}
                  onSelectionChange={(selected) => selection.updateSelection(user, selected)}
                  selectable={isSelectable(user)}
                  selected={selection.selectedIds.has(user.id)}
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
