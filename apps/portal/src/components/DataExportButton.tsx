import { useEffect, useRef, useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import { Download } from "lucide-preact";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { createTableCsv, type ExportColumn } from "../shared/table-csv.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

export function DataExportButton<T extends object>({
  filename,
  columns,
  loadRows,
  disabled = false,
}: {
  filename: string;
  columns: ExportColumn<T>[];
  loadRows: (onProgress?: (loadedCount: number) => void) => Promise<T[]>;
  disabled?: boolean;
}) {
  const { hasPermission } = usePortalAuth();
  const canManageOperations = hasPermission("manageOperations");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [fieldFilter, setFieldFilter] = useState("");
  const [loadedCount, setLoadedCount] = useState(0);
  const [error, setError] = useState<string | Error | null>(null);
  const exportMutation = useMutation({
    mutationFn: loadRows,
    gcTime: 0,
  });
  const exporting = exportMutation.isPending;
  const sortedColumns = columns.toSorted((left, right) => left.label.localeCompare(right.label));
  const normalizedFilter = fieldFilter.trim().toLocaleLowerCase();
  const visibleColumns = normalizedFilter
    ? sortedColumns.filter(({ label }) => label.toLocaleLowerCase().includes(normalizedFilter))
    : sortedColumns;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!canManageOperations || !open || !dialog) {
      return undefined;
    }
    if (!dialog.open) {
      dialog.showModal();
    }

    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      if (dialog.open) {
        dialog.close();
      }
    };
  }, [canManageOperations, open]);

  if (!canManageOperations) {
    return null;
  }

  async function exportCsv() {
    if (!selected.length || exporting) {
      return;
    }
    setLoadedCount(0);
    setError(null);
    try {
      const rows = await exportMutation.mutateAsync(setLoadedCount);
      const chosenColumns = sortedColumns.filter(({ key }) => selected.includes(key));
      const csv = createTableCsv(rows, chosenColumns);
      const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${filename}.csv`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason : "Unable to export this table.");
    } finally {
      exportMutation.reset();
    }
  }

  return (
    <>
      <Button
        disabled={disabled || exporting}
        onClick={() => {
          setError(null);
          setFieldFilter("");
          setLoadedCount(0);
          setSelected(columns.map(({ key }) => key));
          setOpen(true);
        }}
        aria-label="Export CSV"
        title="Export CSV"
        type="button"
        variant="secondary"
        size="icon"
      >
        <Download aria-hidden="true" size={18} />
      </Button>
      {open && (
        <dialog
          aria-labelledby="table-export-title"
          class="max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl backdrop:bg-slate-950/60 sm:p-6"
          onCancel={() => setOpen(false)}
          ref={dialogRef}
          style={{
            left: "50%",
            margin: 0,
            position: "fixed",
            right: "auto",
            bottom: "auto",
            top: "50%",
            transform: "translate(-50%, -50%)",
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void exportCsv();
            }}
          >
            <div class="mb-4">
              <h2 class="text-lg font-semibold text-slate-900" id="table-export-title">
                Export table data
              </h2>
              <p class="mt-1 text-sm text-slate-600">
                Choose the fields to include in the CSV file.
              </p>
            </div>
            <div class="mb-3 flex gap-2">
              <Button
                class="min-h-9 px-3 text-sm"
                onClick={() => setSelected(columns.map(({ key }) => key))}
                type="button"
                variant="secondary"
              >
                Select all
              </Button>
              <Button
                class="min-h-9 px-3 text-sm"
                onClick={() => setSelected([])}
                type="button"
                variant="secondary"
              >
                Clear
              </Button>
            </div>
            {exporting && (
              <output aria-live="polite" class="mb-3 block text-sm text-slate-600">
                Loading records… {loadedCount.toLocaleString()} loaded
              </output>
            )}
            {columns.length ? (
              <>
                <input
                  aria-label="Filter fields"
                  class="mb-3 min-h-10 w-full rounded-md border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
                  onInput={(event) => setFieldFilter(event.currentTarget.value)}
                  placeholder="Filter fields"
                  type="search"
                  value={fieldFilter}
                />
                <fieldset class="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 p-3">
                  <legend class="sr-only">Fields to export</legend>
                  {visibleColumns.length ? (
                    visibleColumns.map(({ key, label }) => (
                      <label
                        class="flex min-h-9 items-center gap-2 text-sm text-slate-800"
                        key={key}
                      >
                        <input
                          checked={selected.includes(key)}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            setSelected((current) =>
                              checked
                                ? [...current, key]
                                : current.filter((value) => value !== key),
                            );
                          }}
                          type="checkbox"
                        />
                        {label}
                      </label>
                    ))
                  ) : (
                    <p class="py-2 text-sm text-slate-600">No fields match “{fieldFilter}”.</p>
                  )}
                </fieldset>
              </>
            ) : (
              !error && <p class="py-4 text-sm text-slate-600">No exportable fields found.</p>
            )}
            {error && (
              <div class="mt-4">
                <Notice role="alert" tone="warning">
                  <ErrorContent error={error} />
                </Notice>
              </div>
            )}
            <div class="mt-5 flex justify-end gap-3">
              <Button
                disabled={exporting}
                onClick={() => setOpen(false)}
                type="button"
                variant="secondary"
              >
                Cancel
              </Button>
              <Button disabled={!selected.length || exporting} type="submit" variant="primary">
                {exporting ? "Preparing CSV…" : "Download CSV"}
              </Button>
            </div>
          </form>
        </dialog>
      )}
    </>
  );
}
