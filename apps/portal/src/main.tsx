import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import { PantryQueryProvider } from "@thecaringplace/open-pantry-query";
import App from "./App.js";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing app root element");
}

render(
  <PantryQueryProvider cacheScope="portal-shell">
    <BrandingProvider appTitle="Portal">
      <App />
    </BrandingProvider>
  </PantryQueryProvider>,
  root,
);
