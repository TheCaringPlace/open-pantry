import { useEffect, useRef, useState } from "preact/hooks";
import { Button, RequiredIndicator } from "@thecaringplace/open-pantry-ui";
import { Check, Search, X } from "lucide-preact";
import type { PageLoader } from "../shared/pagination.js";
import { usePagedData } from "./usePagedData.js";
import { PaginationControls } from "./PaginationControls.js";
import { PagedDataError } from "./PagedDataError.js";
import { SearchField } from "./SearchField.js";

export interface EntitySelection {
  id: string;
  label: string;
  description?: string;
}

export function EntityPicker<T>({
  label,
  loadPage,
  loadById,
  getId,
  getLabel,
  getDescription,
  selected = null,
  selectedItems = [],
  multiple = false,
  required = false,
  disabled = false,
  showLabel = true,
  onSelect,
  onClear,
  onRemove,
  emptyMessage,
  unavailableLabel,
}: {
  label: string;
  loadPage: PageLoader<T>;
  loadById: (id: string) => Promise<T>;
  getId: (item: T) => string;
  getLabel: (item: T) => string;
  getDescription?: (item: T) => string;
  selected?: EntitySelection | null;
  selectedItems?: readonly EntitySelection[];
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  showLabel?: boolean;
  onSelect: (value: T) => void;
  onClear?: () => void;
  onRemove?: (id: string) => void;
  emptyMessage?: string;
  unavailableLabel?: string;
}) {
  const [firstPage, setFirstPage] = useState<T[]>([]);
  const [firstPageLoading, setFirstPageLoading] = useState(true);
  const [firstPageError, setFirstPageError] = useState<string | null>(null);
  const [firstPageRetry, setFirstPageRetry] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [resolvedSelection, setResolvedSelection] = useState<EntitySelection | null>(null);
  const getIdRef = useRef(getId);
  const getLabelRef = useRef(getLabel);
  const selectedRef = useRef(selected);

  useEffect(() => {
    getIdRef.current = getId;
    getLabelRef.current = getLabel;
    selectedRef.current = selected;
  });

  useEffect(() => {
    let active = true;
    setFirstPageLoading(true);
    setFirstPageError(null);
    void loadPage({ cursor: null, search: null })
      .then(({ items }) => {
        if (active) {
          setFirstPage(items);
        }
        return undefined;
      })
      .catch((cause: unknown) => {
        if (active) {
          setFirstPageError(cause instanceof Error ? cause.message : "Unable to load records.");
        }
      })
      .finally(() => {
        if (active) {
          setFirstPageLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [firstPageRetry, loadPage]);

  const selectedId = selected?.id ?? null;

  useEffect(() => {
    let active = true;
    if (!selectedId) {
      setResolvedSelection(null);
      return () => {
        active = false;
      };
    }
    if (firstPageLoading) {
      return () => {
        active = false;
      };
    }

    const itemOnFirstPage = firstPage.find((item) => getIdRef.current(item) === selectedId);
    if (itemOnFirstPage) {
      const currentSelection = selectedRef.current;
      setResolvedSelection({
        id: selectedId,
        label: getLabelRef.current(itemOnFirstPage),
        ...(currentSelection?.description ? { description: currentSelection.description } : {}),
      });
      return () => {
        active = false;
      };
    }

    setResolvedSelection({ id: selectedId, label: `Loading ${label.toLowerCase()}…` });
    void loadById(selectedId)
      .then((item) => {
        if (getIdRef.current(item) !== selectedId) {
          throw new Error("The lookup returned a different record.");
        }
        if (active) {
          const currentSelection = selectedRef.current;
          setResolvedSelection({
            id: selectedId,
            label: getLabelRef.current(item),
            ...(currentSelection?.description ? { description: currentSelection.description } : {}),
          });
        }
        return undefined;
      })
      .catch(() => {
        if (active) {
          setResolvedSelection({
            id: selectedId,
            label: unavailableLabel ?? `${label} unavailable`,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [firstPage, firstPageLoading, label, loadById, selectedId, unavailableLabel]);

  let selectedForDisplay: EntitySelection | null = null;
  if (selectedId) {
    if (resolvedSelection?.id === selectedId) {
      selectedForDisplay = resolvedSelection;
    } else {
      selectedForDisplay = { id: selectedId, label: `Loading ${label.toLowerCase()}…` };
    }
  }

  const selectedIds = new Set(selectedItems.map((item) => item.id));

  return (
    <section aria-label={`${label} selector`} class="space-y-1.5">
      {showLabel && (
        <span class="block text-sm font-semibold text-slate-700">
          {label}
          {required && <RequiredIndicator />}
        </span>
      )}
      <div class="flex w-full items-center gap-2">
        <select
          aria-label={label}
          class="min-h-11 min-w-0 rounded-lg border border-slate-300 bg-white px-3"
          disabled={disabled || (firstPageLoading && firstPage.length === 0)}
          onChange={(event) => {
            const { value } = event.currentTarget;
            if (!value) {
              onClear?.();
              return;
            }
            const item = firstPage.find((candidate) => getId(candidate) === value);
            if (item) {
              onSelect(item);
            }
          }}
          required={required}
          style={{ flex: "4 1 0%" }}
          value={selectedForDisplay?.id ?? ""}
        >
          <option disabled={Boolean(selectedForDisplay) && !onClear} value="">
            Choose {label.toLowerCase()}
          </option>
          {selectedForDisplay &&
            !firstPage.some((item) => getId(item) === selectedForDisplay.id) && (
              <option value={selectedForDisplay.id}>{selectedForDisplay.label}</option>
            )}
          {firstPage.map((item) => {
            const id = getId(item);
            return (
              <option disabled={selectedIds.has(id)} key={id} value={id}>
                {getLabel(item)}
              </option>
            );
          })}
        </select>
        <Button
          variant="secondary"
          size="icon"
          class="shrink-0"
          aria-label={`Search ${label.toLowerCase()}`}
          disabled={disabled}
          onClick={() => setSearchOpen(true)}
          type="button"
        >
          <Search aria-hidden="true" size={18} />
        </Button>
      </div>
      {firstPageError && (
        <PagedDataError
          error={firstPageError}
          onRetry={() => setFirstPageRetry((count) => count + 1)}
        />
      )}
      {searchOpen && (
        <EntityPickerSearch<T>
          getId={getId}
          getLabel={getLabel}
          label={label}
          loadPage={loadPage}
          multiple={multiple}
          onClose={() => setSearchOpen(false)}
          onSelect={(item) => {
            onSelect(item);
            if (!multiple) {
              setSearchOpen(false);
            }
          }}
          selected={selectedForDisplay}
          selectedItems={selectedItems}
          {...(getDescription ? { getDescription } : {})}
          {...(emptyMessage !== undefined ? { emptyMessage } : {})}
          {...(onRemove ? { onRemove } : {})}
        />
      )}
    </section>
  );
}

function EntityPickerSearch<T>({
  label,
  loadPage,
  getId,
  getLabel,
  getDescription,
  selected,
  selectedItems,
  multiple,
  onSelect,
  onRemove,
  onClose,
  emptyMessage,
}: {
  label: string;
  loadPage: PageLoader<T>;
  getId: (item: T) => string;
  getLabel: (item: T) => string;
  getDescription?: (item: T) => string;
  selected: EntitySelection | null;
  selectedItems: readonly EntitySelection[];
  multiple: boolean;
  onSelect: (value: T) => void;
  onRemove?: (id: string) => void;
  onClose: () => void;
  emptyMessage?: string;
}) {
  const data = usePagedData(loadPage);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const alreadySelected = new Set([
    ...selectedItems.map((item) => item.id),
    ...(selected ? [selected.id] : []),
  ]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      dialog.showModal();
    }
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  return (
    <dialog
      aria-label={`Search ${label.toLowerCase()}`}
      class="max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm sm:p-6"
      onCancel={() => onClose()}
      ref={dialogRef}
      style={{
        left: "50%",
        maxHeight: "90vh",
        margin: 0,
        position: "fixed",
        right: "auto",
        bottom: "auto",
        top: "50%",
        transform: "translate(-50%, -50%)",
        width: "min(42rem, calc(100vw - 2rem))",
      }}
    >
      <section class="space-y-4">
        <div class="flex items-center justify-between gap-4">
          <h2 class="text-lg font-semibold text-slate-900">Search {label.toLowerCase()}</h2>
          <Button
            variant="secondary"
            size="icon"
            aria-label="Close search"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </Button>
        </div>
        {multiple && selectedItems.length > 0 && (
          <ul class="flex flex-wrap gap-2">
            {selectedItems.map((item) => (
              <li
                class="flex items-center gap-2 rounded-full bg-brand-primary/10 px-3 py-1.5 text-sm text-brand-secondary"
                key={item.id}
              >
                <span class="font-medium">{item.label}</span>
                <Button
                  variant="danger-text"
                  size="icon"
                  aria-label={`Remove ${item.label}`}

                  onClick={() => onRemove?.(item.id)}
                  type="button"
                >
                  <X aria-hidden="true" size={16} />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <SearchField
          label={label}
          onSearchChange={data.setSearch}
          search={data.search}
          disabled={data.loading}
        />
        {data.error && <PagedDataError error={data.error} onRetry={data.reload} />}
        {data.loading && data.items.length === 0 && (
          <p class="text-sm text-slate-500">Loading {label.toLowerCase()}…</p>
        )}
        {!data.loading && !data.error && data.items.length === 0 && (
          <p class="text-sm text-slate-500">{emptyMessage ?? `No ${label.toLowerCase()} found.`}</p>
        )}
        {data.items.length > 0 && (
          <ul class="max-h-64 divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 bg-white">
            {data.items.map((item) => {
              const id = getId(item);
              const isSelected = alreadySelected.has(id);
              return (
                <li class="flex items-center justify-between gap-3 p-3" key={id}>
                  <div class="min-w-0">
                    <p class="truncate font-medium text-slate-900">{getLabel(item)}</p>
                    {getDescription && (
                      <p class="truncate text-sm text-slate-600">{getDescription(item)}</p>
                    )}
                  </div>
                  <Button
                    variant={isSelected ? "primary" : "secondary"}
                    size="icon"
                    class="shrink-0"
                    aria-label={(() => {
                      if (isSelected) {
                        return `${getLabel(item)} selected`;
                      }
                      if (multiple) {
                        return `Add ${getLabel(item)}`;
                      }
                      return `Choose ${getLabel(item)}`;
                    })()}
                    aria-pressed={isSelected}
                    disabled={isSelected}
                    onClick={() => onSelect(item)}
                    type="button"
                  >
                    {isSelected || !multiple ? <Check aria-hidden="true" size={18} /> : "Add"}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <PaginationControls
          loading={data.loading}
          onPrevious={data.previous}
          onNext={data.next}
          hasPrevious={data.hasPrevious}
          hasNext={data.hasNext}
          page={data.page}
        />
      </section>
    </dialog>
  );
}
