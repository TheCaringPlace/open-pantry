import { createContext, type ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import type { AccessPermission, Session } from "@thecaringplace/open-pantry-contracts";

type AuthenticatedUser = Extract<Session, { authenticated: true }>["user"];

type PortalAuth = {
  user: AuthenticatedUser;
  hasPermission: (permission: AccessPermission) => boolean;
};

const PortalAuthContext = createContext<PortalAuth | null>(null);

export function PortalAuthProvider({
  user,
  children,
}: {
  user: AuthenticatedUser;
  children: ComponentChildren;
}) {
  const auth: PortalAuth = {
    user,
    hasPermission: (permission) => user.access.includes(permission),
  };

  return <PortalAuthContext.Provider value={auth}>{children}</PortalAuthContext.Provider>;
}

export function usePortalAuth(): PortalAuth {
  const auth = useContext(PortalAuthContext);
  if (!auth) {
    throw new Error("usePortalAuth must be used within PortalAuthProvider.");
  }
  return auth;
}
