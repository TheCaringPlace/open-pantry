import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { X } from "lucide-preact";
import { ActionMenu, Button } from "@thecaringplace/open-pantry-ui";

export interface TableSelectableItem {
  id: string;
}

export function useTableSelectionDelete<T extends TableSelectableItem>({
  selectedItems,
  removeSelected,
  deleteSelectedItems,
  onSuccess,
  canDelete,
  singularLabel,
  pluralLabel,
  getSingleTarget,
}: {
  selectedItems: T[];
  removeSelected: (ids: readonly string[]) => void;
  deleteSelectedItems: (items: T[]) => Promise<PromiseSettledResult<string>[]>;
  onSuccess: () => void | Promise<unknown>;
  canDelete: boolean;
  singularLabel: string;
  pluralLabel: string;
  getSingleTarget?: (item: T) => string;
}) {
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: deleteSelectedItems,
    onSuccess: async () => {
      await onSuccess();
    },
  });

  async function deleteSelected() {
    if (selectedItems.length === 0 || mutation.isPending || !canDelete) {
      return;
    }
    const [singleItem] = selectedItems;
    const target =
      selectedItems.length === 1 && singleItem
        ? (getSingleTarget?.(singleItem) ?? `this ${singularLabel}`)
        : `${selectedItems.length} ${pluralLabel}`;
    if (!window.confirm(`Permanently delete ${target}? This cannot be undone.`)) {
      return;
    }

    clearMessages();
    try {
      const results = await mutation.mutateAsync(selectedItems);
      const deletedIds = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      const failedCount = results.length - deletedIds.length;
      removeSelected(deletedIds);
      if (deletedIds.length > 0) {
        setNotice(
          `${deletedIds.length} ${deletedIds.length === 1 ? singularLabel : pluralLabel} deleted.`,
        );
      }
      if (failedCount > 0) {
        setError(
          `${failedCount} ${singularLabel}${failedCount === 1 ? " could" : "s could"} not be deleted. Try again or clear the selection.`,
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason : `Unable to delete selected ${pluralLabel}.`);
    }
  }

  function clearMessages() {
    setError(null);
    setNotice(null);
  }

  return {
    error,
    notice,
    isPending: mutation.isPending,
    deleteSelected,
    clearMessages,
  };
}

export function useTableSelection<T extends TableSelectableItem>() {
  const [selectedItems, setSelectedItems] = useState<T[]>([]);
  const selectedIds = new Set(selectedItems.map(({ id }) => id));

  function updateSelection(item: T, selected: boolean) {
    setSelectedItems((current) => {
      if (!selected) {
        return current.filter(({ id }) => id !== item.id);
      }
      return current.some(({ id }) => id === item.id) ? current : [...current, item];
    });
  }

  function updatePageSelection(
    items: T[],
    selected: boolean,
    isSelectable: (item: T) => boolean = () => true,
  ) {
    const pageIds = new Set(items.filter(isSelectable).map(({ id }) => id));
    setSelectedItems((current) => {
      if (!selected) {
        return current.filter(({ id }) => !pageIds.has(id));
      }
      const currentIds = new Set(current.map(({ id }) => id));
      return [
        ...current,
        ...items.filter((item) => isSelectable(item) && !currentIds.has(item.id)),
      ];
    });
  }

  function removeSelected(ids: readonly string[]) {
    const removedIds = new Set(ids);
    setSelectedItems((current) => current.filter(({ id }) => !removedIds.has(id)));
  }

  function isPageSelected(items: T[], isSelectable: (item: T) => boolean = () => true) {
    const selectableItems = items.filter(isSelectable);
    return selectableItems.length > 0 && selectableItems.every(({ id }) => selectedIds.has(id));
  }

  return {
    selectedItems,
    selectedIds,
    updateSelection,
    updatePageSelection,
    removeSelected,
    clearSelection: () => setSelectedItems([]),
    isPageSelected,
  };
}

export function TableSelectionBar({
  count,
  singularLabel,
  pluralLabel,
  onClear,
  children,
}: {
  count: number;
  singularLabel: string;
  pluralLabel: string;
  onClear: () => void;
  children?: ComponentChildren;
}) {
  if (count === 0) {
    return null;
  }

  return (
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p class="text-sm font-medium text-slate-800">
          {count} {count === 1 ? singularLabel : pluralLabel} selected
        </p>
        <Button
          aria-label="Clear selection"
          onClick={onClear}
          size="icon"
          title="Clear selection"
          type="button"
          variant="quiet"
        >
          <X aria-hidden="true" size={18} />
        </Button>
      </div>
      {children}
    </div>
  );
}

export function TableSelectionMenu({
  selectedCount,
  singleItemActions,
  canDelete,
  isDeleting,
  onDelete,
  disabledDeleteMessage,
}: {
  selectedCount: number;
  singleItemActions?: ComponentChildren;
  canDelete: boolean;
  isDeleting: boolean;
  onDelete: () => void;
  disabledDeleteMessage?: string;
}) {
  const hasSingleItemActions = selectedCount === 1 && singleItemActions !== undefined;

  return (
    <ActionMenu>
      {hasSingleItemActions && <div class="space-y-0.5 pb-1">{singleItemActions}</div>}
      <div class={hasSingleItemActions ? "border-t border-slate-200 pt-1" : ""}>
        <Button
          class="w-full justify-start rounded-md px-3 text-red-700 hover:bg-red-50 hover:text-red-800"
          disabled={!canDelete || isDeleting}
          onClick={onDelete}
          type="button"
          variant="quiet"
        >
          {isDeleting ? "Deleting…" : "Delete"}
        </Button>
        {!canDelete && disabledDeleteMessage && (
          <p class="mt-2 max-w-56 px-3 text-xs text-slate-600">{disabledDeleteMessage}</p>
        )}
      </div>
    </ActionMenu>
  );
}

export function TableSelectionHeaderCell({
  checked,
  disabled,
  label = "Select all items on this page",
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label?: string;
  onChange: (selected: boolean) => void;
}) {
  return (
    <th class="w-12 px-4 py-3">
      <input
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
        type="checkbox"
      />
    </th>
  );
}

export function TableSelectionCell({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (selected: boolean) => void;
}) {
  return (
    <td class="px-4 py-4">
      <input
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
        type="checkbox"
      />
    </td>
  );
}

export function SelectableTableRow({
  selected,
  onSelectionChange,
  selectable = true,
  className = "",
  children,
}: {
  selected: boolean;
  onSelectionChange: (selected: boolean) => void;
  selectable?: boolean;
  className?: string;
  children: ComponentChildren;
}) {
  const selectionClass = selected
    ? "bg-brand-primary/5 hover:bg-brand-primary/10"
    : "hover:bg-slate-50";
  return (
    <tr
      class={`${selectionClass} ${selectable ? "cursor-pointer" : ""} ${className}`.trim()}
      onClick={
        selectable
          ? (event) => {
              const target = event.target;
              if (
                !(target instanceof Element) ||
                target.closest('a, button, input, select, textarea, [role="button"], [role="link"]')
              ) {
                return;
              }
              onSelectionChange(!selected);
            }
          : undefined
      }
    >
      {children}
    </tr>
  );
}
