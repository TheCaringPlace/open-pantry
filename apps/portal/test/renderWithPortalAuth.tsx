import type { ComponentChildren } from "preact";
import type { AccessPermission } from "@thecaringplace/open-pantry-contracts";
import { render } from "@testing-library/preact";
import { PortalAuthProvider } from "../src/auth/PortalAuthContext.js";

export function renderWithPortalAuth(ui: ComponentChildren, access: AccessPermission[] = []) {
  return render(
    <PortalAuthProvider
      user={{
        id: "user-1",
        name: "Alex King",
        email: "alex@example.com",
        emailVerified: true,
        role: "user",
        colorMode: "system",
        access,
      }}
    >
      {ui}
    </PortalAuthProvider>,
  );
}
