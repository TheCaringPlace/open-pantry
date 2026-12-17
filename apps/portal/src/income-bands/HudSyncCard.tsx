import { useState } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import type { HudPreviewRequest, IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";
import { Button, ErrorContent, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { getHudRegions, getHudSyncStatus } from "./api.js";

const controlClass = "h-9 w-full rounded-lg border border-slate-300 px-2";
export function HudSyncCard({
  savedRegion,
  saving,
  loading,
  loadError,
  onLoad,
  onRegionChange,
}: {
  savedRegion: IncomeBandSettings["hudRegion"];
  saving: boolean;
  loading: boolean;
  loadError: Error | null;
  onLoad: (region: HudPreviewRequest["region"]) => void;
  onRegionChange: () => void;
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
  const options = regions.data ?? [];
  const selected = options.find(({ id }) => id === regionId);
  const results = options
    .filter(
      ({ id, name }) => id === regionId || name.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .toSorted((left, right) => left.name.localeCompare(right.name));
  const lookupError = status.error ?? states.error ?? regions.error ?? loadError;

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
          <p class="text-sm text-slate-600">
            Loading HUD limits replaces the values in the form below. Changes are saved only when
            you select Save.
          </p>
          <fieldset class="flex flex-wrap items-end gap-3" disabled={saving || loading}>
            <label class="block w-52 space-y-1 text-sm font-medium">
              <span>Area type or state</span>
              <select
                class={controlClass}
                value={scope}
                onChange={(event) => {
                  setScope(event.currentTarget.value);
                  setRegionId("");
                  setSearch("");
                  onRegionChange();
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
                  onRegionChange();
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
              disabled={!selected || saving || loading}
              onClick={() => {
                if (selected) {
                  onLoad({ ...selected, state: scope === "metro" ? null : scope });
                }
              }}
            >
              {loading ? "Loading HUD limits…" : "Load HUD limits"}
            </Button>
          </fieldset>
          {regions.isSuccess && results.length === 0 && (
            <output class="block text-sm text-slate-600">No matching regions.</output>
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
