import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import { ClientKioskApp } from "./ClientKioskApp.js";
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the shared Tailwind stylesheet.
import "@thecaringplace/open-pantry-ui/style.css";

render(
  <BrandingProvider appTitle="Client Visit Kiosk">
    <ClientKioskApp />
  </BrandingProvider>,
  document.getElementById("app")!,
);
