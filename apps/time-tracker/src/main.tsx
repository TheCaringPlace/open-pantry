import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import { TimeTrackingApp } from "./TimeTrackingApp.js";
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the shared Tailwind stylesheet.
import "@thecaringplace/open-pantry-ui/style.css";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing app root element");
}

render(
  <BrandingProvider appTitle="Time Tracker">
    <TimeTrackingApp />
  </BrandingProvider>,
  root,
);
