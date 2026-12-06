import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import { ClientKioskApp } from "./ClientKioskApp.js";
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the shared Tailwind stylesheet.
import "@thecaringplace/open-pantry-ui/style.css";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Client kiosk root element was not found.");
}

render(
  <BrandingProvider appTitle="Client Visit Kiosk">
    <ClientKioskApp />
  </BrandingProvider>,
  root,
);
