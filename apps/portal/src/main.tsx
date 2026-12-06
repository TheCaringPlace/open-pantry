import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import App from "./App.js";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing app root element");
}

render(
  <BrandingProvider appTitle="Portal">
    <App />
  </BrandingProvider>,
  root,
);
