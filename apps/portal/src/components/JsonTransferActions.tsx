import { useRef } from "preact/hooks";
import { Button } from "@thecaringplace/open-pantry-ui";

export interface JsonTransferActionsProps {
  exportDescription: string;
  importDescription: string;
  exportLabel: string;
  chooseFileLabel: string;
  fileInputLabel: string;
  working: boolean;
  onExport: () => void;
  onFileChange: (event: Event) => void;
}

export function JsonTransferActions({
  exportDescription,
  importDescription,
  exportLabel,
  chooseFileLabel,
  fileInputLabel,
  working,
  onExport,
  onFileChange,
}: JsonTransferActionsProps) {
  const fileInput = useRef<HTMLInputElement>(null);

  return (
    <div class="grid gap-5 border-t border-slate-200 pt-5 sm:grid-cols-2">
      <div class="space-y-3">
        <h2 class="text-lg font-semibold text-slate-900">Export</h2>
        <p class="text-sm leading-6 text-slate-600">{exportDescription}</p>
        <Button variant="primary" disabled={working} onClick={onExport} type="button">
          {working ? "Please wait…" : exportLabel}
        </Button>
      </div>

      <div class="space-y-3">
        <h2 class="text-lg font-semibold text-slate-900">Import</h2>
        <p class="text-sm leading-6 text-slate-600">{importDescription}</p>
        <input
          accept="application/json,.json"
          aria-label={fileInputLabel}
          class="sr-only"
          disabled={working}
          onChange={onFileChange}
          ref={fileInput}
          type="file"
        />
        <Button
          variant="secondary"
          disabled={working}
          onClick={() => fileInput.current?.click()}
          type="button"
        >
          {working ? "Please wait…" : chooseFileLabel}
        </Button>
      </div>
    </div>
  );
}
