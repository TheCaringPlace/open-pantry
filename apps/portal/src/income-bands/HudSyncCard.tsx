import { useState } from "preact/hooks";
import { useMutation, useQuery } from "@tanstack/preact-query";
import type {
  HudIncomeBandPreview,
  IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";
import { Button, ErrorContent, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { getHudRegions, getHudSyncStatus, previewHudIncomeBands } from "./api.js";

const controlClass = "h-9 w-full rounded-lg border border-slate-300 px-2";
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function HudSyncCard({
  savedRegion,
  saving,
  onApply,
}: {
  savedRegion: IncomeBandSettings["hudRegion"];
  saving: boolean;
  onApply: (settings: IncomeBandSettings) => Promise<boolean>;
}) {
  const [scope, setScope] = useState(savedRegion?.state ?? "metro");
  const [regionId, setRegionId] = useState(savedRegion?.id ?? "");
  const [search, setSearch] = useState("");
  const status = useQuery({ queryKey: ["hud-sync-status"], queryFn: getHudSyncStatus });
  const enabled = status.data?.enabled === true;
  const states = useQuery({
    queryKey: ["hud-regions", "states"],
    queryFn: () => getHudRegions("states"),
    enabled,
  });
  const regions = useQuery({
    queryKey: ["hud-regions", scope],
    queryFn: () => getHudRegions(scope),
    enabled,
  });
  const preview = useMutation({ mutationFn: previewHudIncomeBands });
  const options = regions.data ?? [];
  const selected = options.find(({ id }) => id === regionId);
  const results = options
    .filter(
      ({ id, name }) => id === regionId || name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .toSorted((left, right) => left.name.localeCompare(right.name));
  const lookupError = status.error ?? states.error ?? regions.error ?? preview.error;

  return (
    <AdminCard class="space-y-3 !p-3 sm:!p-4">
      <h2 class="text-base font-semibold">Sync from HUD</h2>
      {status.isPending && (
        <output class="block text-sm text-slate-600">Checking HUD sync availability…</output>
      )}
      {status.data?.enabled === false && (
        <p class="text-sm text-slate-600">
          HUD sync requires a HUD API token on the server. You can still add and edit income bands
          manually.
        </p>
      )}
      {enabled && (
        <>
          <fieldset class="flex flex-wrap items-end gap-3" disabled={saving || preview.isPending}>
            <label class="block w-52 space-y-1 text-sm font-medium">
              <span>Area type or state</span>
              <select
                class={controlClass}
                value={scope}
                onChange={(event) => {
                  setScope(event.currentTarget.value);
                  setRegionId("");
                  setSearch("");
                  preview.reset();
                }}
              >
                <option value="metro">HUD metro areas</option>
                <optgroup label="Counties and towns by state">
                  {states.data?.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label class="block w-52 space-y-1 text-sm font-medium">
              <span>Search regions</span>
              <input
                class={controlClass}
                type="search"
                value={search}
                onInput={(event) => setSearch(event.currentTarget.value)}
              />
            </label>
            <label class="block w-full max-w-sm space-y-1 text-sm font-medium">
              <span>HUD region</span>
              <select
                class={controlClass}
                value={regionId}
                disabled={regions.isPending}
                onChange={(event) => {
                  setRegionId(event.currentTarget.value);
                  preview.reset();
                }}
              >
                <option value="">
                  {regions.isPending ? "Loading regions…" : "Select a region"}
                </option>
                {results.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              variant="secondary"
              size="standard"
              disabled={!selected || saving || preview.isPending}
              onClick={() => {
                if (selected) {
                  preview.mutate({ ...selected, state: scope === "metro" ? null : scope });
                }
              }}
            >
              {preview.isPending ? "Loading preview…" : "Preview HUD limits"}
            </Button>
          </fieldset>
          {regions.isSuccess && results.length === 0 && (
            <output class="block text-sm text-slate-600">No matching regions.</output>
          )}
          {preview.data && (
            <HudPreview
              preview={preview.data}
              saving={saving}
              onApply={async () => {
                if (await onApply(preview.data.settings)) {
                  preview.reset();
                }
              }}
            />
          )}
        </>
      )}
      {lookupError && (
        <Notice role="alert" tone="warning">
          <ErrorContent error={lookupError} />
        </Notice>
      )}
      {enabled && (
        <p class="text-sm text-slate-600">
          This product uses the HUD User Data API but is not endorsed or certified by HUD User.
        </p>
      )}
    </AdminCard>
  );
}

function HudPreview({
  preview,
  saving,
  onApply,
}: {
  preview: HudIncomeBandPreview;
  saving: boolean;
  onApply: () => Promise<void>;
}) {
  const { settings, year } = preview;
  return (
    <div class="space-y-3 border-t border-slate-200 pt-3" aria-live="polite">
      <div>
        <h3 class="font-semibold">
          FY {year} · {settings.hudRegion?.name}
        </h3>
        <p class="text-sm text-slate-600">
          Applying these limits replaces the current income bands and refreshes household
          classifications.
        </p>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full min-w-max border-collapse text-sm">
          <caption class="sr-only">HUD annual income limits by household size</caption>
          <thead class="bg-slate-100">
            <tr>
              <th class="p-2 text-left" scope="col">
                Income limit category
              </th>
              {Array.from({ length: settings.maxHouseholdSize }, (_, index) => (
                <th class="p-2 text-right" scope="col" key={index}>
                  {index + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {settings.bands.map((band) => (
              <tr class="border-b border-slate-200" key={band.id}>
                <th class="p-2 text-left font-medium" scope="row">
                  {band.label}
                </th>
                {band.annualIncomeLimits.map((limit, index) => (
                  <td class="p-2 text-right tabular-nums" key={index}>
                    {usd.format(limit)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button
        type="button"
        variant="primary"
        size="standard"
        disabled={saving}
        onClick={() => void onApply()}
      >
        {saving ? "Applying…" : "Apply HUD limits"}
      </Button>
    </div>
  );
}
