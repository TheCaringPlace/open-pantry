import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import type {
  AccessPermission,
  PublicReportDefinition,
} from "@thecaringplace/open-pantry-contracts";
import { BrandLockup, SignOutForm } from "@thecaringplace/open-pantry-ui";
import {
  BriefcaseBusiness,
  BarChart3,
  ArrowDownUp,
  Building2,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  Clock3,
  HandCoins,
  HeartHandshake,
  KeyRound,
  Landmark,
  LockKeyhole,
  Menu,
  Megaphone,
  Paintbrush,
  Settings,
  ShoppingBasket,
  ShieldCheck,
  Tag,
  UserRound,
  UserStar,
  UsersRound,
} from "lucide-preact";
import { getReportsCatalog } from "../reports/api.js";
import { usePortalAuth } from "../auth/PortalAuthContext.js";

type NavigationGroup = {
  label: string;
  permission?: AccessPermission | AccessPermission[];
  items: {
    href: string;
    label: string;
    icon: ComponentChildren;
    permission?: AccessPermission | AccessPermission[];
    requirePermissions?: AccessPermission[];
  }[];
};

type MainNavigationItem = {
  active: boolean;
  href: string;
  label: string;
  icon: ComponentChildren;
};

const mainNavigationClasses =
  "absolute right-0 top-full z-40 mt-2 w-56 flex-col gap-1 rounded-xl border border-slate-200 bg-white p-2 shadow-lg lg:static lg:ml-auto lg:mt-0 lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-1 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none";
const mainNavigationOpenClass = `flex ${mainNavigationClasses}`;
const mainNavigationClosedClass = `hidden ${mainNavigationClasses}`;

export function PortalLayout({
  activePath,
  children,
}: {
  activePath: string;
  children: ComponentChildren;
}) {
  const { user } = usePortalAuth();
  const access = user.access;
  const displayName = user.name || user.email || user.id;
  const canAccessPeople =
    hasContentAccess(access) ||
    access.includes("manageOperations") ||
    access.includes("manageFundraising");
  const canAccessReports = access.includes("viewReports");
  const canAccessFinancials = access.includes("manageFinancials");
  const canAccessFundraising = access.includes("manageFundraising");
  const canAccessAdmin =
    access.includes("manageOperations") ||
    access.includes("manageUsers") ||
    access.includes("manageSettings");
  const inPeople = isPeoplePath(activePath);
  const inOrders = activePath === "/portal/orders" || activePath.startsWith("/portal/orders/");
  const inReports = isReportPath(activePath);
  const inFinancials = isFinancialPath(activePath);
  const inFundraising = isFundraisingPath(activePath);
  const reportsQuery = useQuery({
    queryKey: ["reports-catalog"],
    queryFn: getReportsCatalog,
    enabled: canAccessReports && inReports,
  });
  const reports: PublicReportDefinition[] =
    canAccessReports && inReports ? (reportsQuery.data?.reports ?? []) : [];
  const mainNavigationRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDetailsElement>(null);
  const [mainNavigationOpen, setMainNavigationOpen] = useState(false);
  const isHome = isPortalHomePath(activePath);
  const isPersonalPath = isPersonalPathname(activePath);

  useEffect(() => {
    const mainNavigation = mainNavigationRef.current;
    const userMenu = userMenuRef.current;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (
        mainNavigation &&
        event.target instanceof Node &&
        !mainNavigation.contains(event.target)
      ) {
        setMainNavigationOpen(false);
      }
      if (userMenu && event.target instanceof Node && !userMenu.contains(event.target)) {
        userMenu.open = false;
      }
    };
    const closeOnUserMenuLeave = () => {
      if (userMenu) {
        userMenu.open = false;
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    userMenu?.addEventListener("mouseleave", closeOnUserMenuLeave);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      userMenu?.removeEventListener("mouseleave", closeOnUserMenuLeave);
    };
  }, []);

  useEffect(() => {
    setMainNavigationOpen(false);
  }, [activePath]);

  let navigation: NavigationGroup[];
  if (isHome || isPersonalPath || inPeople) {
    navigation = [];
  } else if (inReports) {
    navigation = getReportsNavigation(reports);
  } else if (inOrders) {
    navigation = [
      {
        label: "Orders",
        items: [
          {
            href: "/portal/orders/new",
            label: "New order",
            icon: <ShoppingBasket aria-hidden="true" size={16} />,
          },
          {
            href: "/portal/orders/history",
            label: "My orders",
            icon: <Clock3 aria-hidden="true" size={16} />,
          },
        ],
      },
    ];
  } else if (inFinancials) {
    navigation = getFinancialNavigation();
  } else if (inFundraising) {
    navigation = getFundraisingNavigation();
  } else {
    navigation = getAdminNavigation(access);
  }
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
  const mainNavigationItems: MainNavigationItem[] = [];
  if (canAccessPeople) {
    mainNavigationItems.push({
      active: inPeople,
      href: "/portal/people",
      label: "People",
      icon: <UserRound aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }
  if (canAccessReports) {
    mainNavigationItems.push({
      active: inReports,
      href: "/portal/reports",
      label: "Reports",
      icon: <BarChart3 aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }
  const canTakeOrders = access.includes("writeContent");
  if (canTakeOrders) {
    mainNavigationItems.push({
      active: inOrders,
      href: "/portal/orders/new",
      label: "Orders",
      icon: <ShoppingBasket aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }
  if (canAccessFinancials) {
    mainNavigationItems.push({
      active: inFinancials,
      href: "/portal/financials",
      label: "Financials",
      icon: <Landmark aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }
  if (canAccessFundraising) {
    mainNavigationItems.push({
      active: inFundraising,
      href: "/portal/campaigns",
      label: "Fundraising",
      icon: <Megaphone aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }
  if (canAccessAdmin) {
    mainNavigationItems.push({
      active:
        !inPeople &&
        !inOrders &&
        !inReports &&
        !inFinancials &&
        !inFundraising &&
        !isHome &&
        !isPersonalPath,
      href: "/portal/admin",
      label: "Admin",
      icon: <ShieldCheck aria-hidden="true" size={20} strokeWidth={1.8} />,
    });
  }

  return (
    <div class="flex min-h-screen flex-col bg-slate-100 text-slate-800">
      <header class="border-b border-slate-200 bg-white print:hidden">
        <div class="flex min-h-16 flex-wrap items-center gap-4 px-4 sm:px-6 lg:px-8">
          <a class="flex items-center gap-4 no-underline" href="/portal/">
            <BrandLockup compact />
            <span class="hidden h-8 border-l border-slate-200 sm:block" />
            <span class="text-sm font-semibold text-slate-600">Open Pantry</span>
          </a>
          {mainNavigationItems.length > 0 && (
            <div class="relative ml-auto lg:static" ref={mainNavigationRef}>
              <button
                aria-controls="main-navigation"
                aria-expanded={mainNavigationOpen}
                aria-label={mainNavigationOpen ? "Close main navigation" : "Open main navigation"}
                class="flex size-11 items-center justify-center rounded-lg text-slate-700 outline-offset-2 hover:bg-slate-100 lg:hidden"
                onClick={() => setMainNavigationOpen((open) => !open)}
                type="button"
              >
                <Menu aria-hidden="true" size={22} />
              </button>
              <nav
                id="main-navigation"
                aria-label="Main navigation"
                class={mainNavigationOpen ? mainNavigationOpenClass : mainNavigationClosedClass}
              >
                {mainNavigationItems.map((item) => (
                  <MainNavigationLink
                    active={item.active}
                    href={item.href}
                    icon={item.icon}
                    key={item.href}
                    label={item.label}
                    onClick={() => setMainNavigationOpen(false)}
                  />
                ))}
              </nav>
            </div>
          )}
          <details class="relative ml-0" ref={userMenuRef}>
            <summary class="flex size-10 cursor-pointer list-none items-center justify-center rounded-full bg-brand-secondary text-sm font-bold text-white outline-offset-2 hover:brightness-110 [&::-webkit-details-marker]:hidden">
              <span>{initials || "U"}</span>
              <span class="sr-only">Open user menu for {displayName}</span>
            </summary>
            <div class="absolute right-0 top-full z-50 w-56 pt-2">
              <div class="rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                <a
                  class="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-100"
                  href="/portal/profile"
                >
                  <UserRound aria-hidden="true" size={16} />
                  <span>User profile</span>
                </a>
                <a
                  class="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-100"
                  href="/portal/my-volunteer"
                >
                  <UserStar aria-hidden="true" size={16} />
                  <span>My volunteer profile</span>
                </a>
                <a
                  class="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-100"
                  href="/portal/access-tokens"
                >
                  <KeyRound aria-hidden="true" size={16} />
                  <span>API tokens</span>
                </a>
                <a
                  class="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 no-underline hover:bg-slate-100"
                  href="/portal/my-time-entries"
                >
                  <Clock3 aria-hidden="true" size={16} />
                  <span>My time entries</span>
                </a>
                <SignOutForm buttonClassName="w-full justify-start" />
              </div>
            </div>
          </details>
        </div>
      </header>

      <div class="flex w-full flex-1 flex-col md:flex-row print:block print:bg-white">
        {navigation.length > 0 && (
          <aside class="shrink-0 border-b border-slate-200 bg-white md:w-64 md:border-b-0 md:border-r print:hidden">
            <nav
              aria-label={`${(() => {
                if (inPeople) {
                  return "People";
                }
                if (inReports) {
                  return "Reports";
                }
                if (inOrders) {
                  return "Orders";
                }
                if (inFinancials) {
                  return "Financials";
                }
                if (inFundraising) {
                  return "Fundraising";
                }
                return "Admin";
              })()} section navigation`}
              class="flex gap-2 overflow-x-auto p-3 md:sticky md:top-0 md:block md:space-y-6 md:p-4"
            >
              {navigation.map((group) => (
                <details class="group shrink-0 md:shrink" key={group.label} open>
                  <summary class="flex cursor-pointer list-none items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 outline-offset-2 hover:bg-slate-50 hover:text-slate-700 [&::-webkit-details-marker]:hidden">
                    <span>{group.label}</span>
                    <ChevronDown
                      aria-hidden="true"
                      class="ml-2 size-4 transition-transform group-open:rotate-180"
                      size={16}
                      strokeWidth={1.5}
                    />
                  </summary>
                  <div class="mt-1 flex gap-1 md:block md:space-y-1">
                    {group.items.map((item) => (
                      <NavigationLink activePath={activePath} item={item} key={item.href} />
                    ))}
                  </div>
                </details>
              ))}
            </nav>
          </aside>
        )}
        <main class="min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-10 print:p-0">
          <div
            class={`mx-auto ${inPeople ? "max-w-7xl" : "max-w-5xl"} space-y-8 print:max-w-none print:space-y-4`}
          >
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function MainNavigationLink({
  active,
  href,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  href: string;
  icon: ComponentChildren;
  label: string;
  onClick?: () => void;
}) {
  return (
    <a
      aria-current={active ? "page" : undefined}
      href={href}
      onClick={onClick}
      title={label}
      class={`inline-flex min-h-11 w-full items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors lg:w-auto lg:justify-center lg:gap-0 lg:px-3 2xl:gap-2 2xl:px-4 ${active ? "text-slate-950 underline decoration-2 underline-offset-4" : "text-slate-700 no-underline hover:bg-slate-100 hover:text-slate-950"}`}
    >
      {icon}
      <span class="not-sr-only lg:sr-only 2xl:not-sr-only">{label}</span>
    </a>
  );
}

function NavigationLink({
  activePath,
  item,
}: {
  activePath: string;
  item: NavigationGroup["items"][number];
}) {
  const active = activePath === item.href || activePath.startsWith(`${item.href}/`);

  return (
    <a
      aria-current={active ? "page" : undefined}
      class={`flex shrink-0 items-center gap-2 rounded-lg border-b-2 px-3 py-2 text-sm md:border-b-0 md:border-l-4 md:py-2.5 ${active ? "border-brand-primary bg-slate-50 font-semibold text-slate-950" : "border-transparent font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950"}`}
      href={item.href}
    >
      {item.icon}
      <span>{item.label}</span>
    </a>
  );
}

function isPeoplePath(path: string) {
  return path === "/portal/people" || path.startsWith("/portal/people/");
}

function isReportPath(path: string) {
  return path === "/portal/reports" || path.startsWith("/portal/reports/");
}

function isFinancialPath(path: string) {
  return path === "/portal/financials" || path.startsWith("/portal/financials/");
}

function isFundraisingPath(path: string) {
  return (
    path === "/portal/campaigns" ||
    path.startsWith("/portal/campaigns/") ||
    path === "/portal/donations" ||
    path.startsWith("/portal/donations/") ||
    path.startsWith("/portal/fundraising/")
  );
}

function isPortalHomePath(path: string) {
  return path === "/portal" || path === "/portal/";
}

function isPersonalPathname(path: string) {
  return (
    path === "/portal/access-tokens" ||
    path === "/portal/profile" ||
    path === "/portal/my-volunteer" ||
    path === "/portal/my-time-entries" ||
    path.startsWith("/portal/my-time-entries/")
  );
}

function hasContentAccess(access: AccessPermission[]) {
  return access.includes("readContent") || access.includes("writeContent");
}

function getAdminNavigation(access: AccessPermission[]): NavigationGroup[] {
  const groups: NavigationGroup[] = [
    {
      label: "Admin overview",
      permission: ["manageOperations", "manageUsers", "manageSettings"],
      items: [
        {
          href: "/portal/admin",
          label: "Overview",
          icon: <Settings aria-hidden="true" size={16} />,
        },
      ],
    },
    {
      label: "Operations",
      permission: "manageOperations",
      items: [
        {
          href: "/portal/facilities",
          label: "Facilities",
          icon: <Building2 aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/order-forms",
          label: "Order forms",
          icon: <ClipboardList aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/product-categories",
          label: "Product categories",
          icon: <Tag aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/products",
          label: "Products",
          icon: <ShoppingBasket aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/service-categories",
          label: "Service categories",
          icon: <Tag aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/services",
          label: "Service types",
          icon: <HeartHandshake aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/visits",
          label: "Visits",
          icon: <CalendarDays aria-hidden="true" size={16} />,
        },
      ],
    },
    {
      label: "Settings",
      permission: "manageSettings",
      items: [
        {
          href: "/portal/branding",
          label: "Branding",
          icon: <Paintbrush aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/fields",
          label: "Fields",
          icon: <ClipboardList aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/income-bands",
          label: "Income bands",
          icon: <BriefcaseBusiness aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/configuration",
          label: "Import/Export",
          icon: <ArrowDownUp aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/settings/reports",
          label: "Reports",
          icon: <BarChart3 aria-hidden="true" size={16} />,
          requirePermissions: ["manageSettings", "viewReports"],
        },
      ],
    },
    {
      label: "Users",
      permission: "manageUsers",
      items: [
        {
          href: "/portal/users",
          label: "User management",
          icon: <UsersRound aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/role-access",
          label: "Roles & permissions",
          icon: <LockKeyhole aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/time-entries",
          label: "Time entries",
          icon: <Clock3 aria-hidden="true" size={16} />,
        },
      ],
    },
  ];
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.permission || hasPermission(access, item.permission)) &&
          (!item.requirePermissions ||
            item.requirePermissions.every((permission) => access.includes(permission))),
      ),
    }))
    .filter(
      (group) =>
        group.items.length > 0 && (!group.permission || hasPermission(access, group.permission)),
    );
}

function getFundraisingNavigation(): NavigationGroup[] {
  return [
    {
      label: "Fundraising",
      items: [
        {
          href: "/portal/campaigns",
          label: "Campaigns",
          icon: <Megaphone aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/donations",
          label: "Donations",
          icon: <HandCoins aria-hidden="true" size={16} />,
        },
      ],
    },
  ];
}

function getReportsNavigation(reports: PublicReportDefinition[]): NavigationGroup[] {
  const items = reports.map((report) => ({
    href: `/portal/reports/${report.id}`,
    label: report.title,
    icon: <BarChart3 aria-hidden="true" size={16} />,
  }));
  return [{ label: "Service reports", items }];
}

function getFinancialNavigation(): NavigationGroup[] {
  return [
    {
      label: "Financial management",
      items: [
        {
          href: "/portal/financials/budget",
          label: "Annual budgets",
          icon: <Landmark aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/financials/summaries",
          label: "Income and expenses",
          icon: <BarChart3 aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/financials/settings",
          label: "Settings",
          icon: <Tag aria-hidden="true" size={16} />,
        },
      ],
    },
  ];
}

function hasPermission(
  access: AccessPermission[],
  permission: AccessPermission | AccessPermission[],
): boolean {
  if (Array.isArray(permission)) {
    return permission.some((item) => hasPermission(access, item));
  }
  return (
    access.includes(permission) || (permission === "readContent" && access.includes("writeContent"))
  );
}
