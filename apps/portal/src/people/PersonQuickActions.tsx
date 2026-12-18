import type { PersonRole } from "@thecaringplace/open-pantry-contracts";
import { ActionLink, MenuItemLink } from "@thecaringplace/open-pantry-ui";

export function PersonQuickActions({
  personId,
  roles,
  canStartOrder,
  canCreateVisit,
  canLogTime,
  canLogDonation,
  presentation = "actions",
}: {
  personId: string;
  roles: PersonRole[];
  canStartOrder: boolean;
  canCreateVisit: boolean;
  canLogTime: boolean;
  canLogDonation: boolean;
  presentation?: "actions" | "menu";
}) {
  const encodedPersonId = encodeURIComponent(personId);
  const actions: { label: string; href: string }[] = [];

  if (roles.includes("client")) {
    if (canStartOrder) {
      actions.push({
        label: "Start Order",
        href: `/portal/orders/new?${new URLSearchParams({ clientId: personId })}`,
      });
    }
    if (canCreateVisit) {
      actions.push({
        label: "Create Visit",
        href: `/portal/people/${encodedPersonId}/visits/new`,
      });
    }
  }
  if (roles.includes("volunteer") && canLogTime) {
    actions.push({
      label: "Log Time",
      href: `/portal/time-entries/new?personId=${encodedPersonId}`,
    });
  }
  if (roles.includes("donor") && canLogDonation) {
    actions.push({
      label: "Log Donation",
      href: `/portal/donations/new?personId=${encodedPersonId}`,
    });
  }

  if (actions.length === 0) {
    return null;
  }

  return (
    <div
      class={
        presentation === "menu" ? "space-y-0.5" : "flex flex-wrap items-center gap-x-3 gap-y-1"
      }
    >
      {actions.map(({ label, href }) =>
        presentation === "menu" ? (
          <MenuItemLink href={href} key={label}>
            {label}
          </MenuItemLink>
        ) : (
          <ActionLink href={href} key={label}>
            {label}
          </ActionLink>
        ),
      )}
    </div>
  );
}
