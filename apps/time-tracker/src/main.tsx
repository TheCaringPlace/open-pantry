import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import { PantryQueryProvider } from "@thecaringplace/open-pantry-query";
import { TimeTrackingApp } from "./TimeTrackingApp.js";
import { getTrackerBranding } from "./api.js";
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the shared Tailwind stylesheet.
import "@thecaringplace/open-pantry-ui/style.css";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing app root element");
}

render(
  <PantryQueryProvider cacheScope="time-tracker">
    <BrandingProvider appTitle="Time Tracker" loadBranding={getTrackerBranding}>
      <TimeTrackingApp />
    </BrandingProvider>
  </PantryQueryProvider>,
  root,
);
