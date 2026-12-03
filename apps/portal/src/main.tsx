import { render } from "preact";
import { BrandingProvider } from "@thecaringplace/open-pantry-ui";
import App from "./App.js";

render(
  <BrandingProvider appTitle="Portal">
    <App />
  </BrandingProvider>,
  document.getElementById("app")!,
);
