import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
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
  HeartHandshake,
  House,
  KeyRound,
  Landmark,
  LockKeyhole,
  Paintbrush,
  Settings,
  ShieldCheck,
  Tag,
  UserRound,
  UserStar,
  UsersRound,
} from "lucide-preact";
import { getReportsCatalog } from "../reports/api.js";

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

const peopleNavigation: NavigationGroup[] = [
  {
    label: "People records",
    permission: ["readContent", "writeContent", "manageOperations"],
    items: [
      {
        href: "/portal/people",
        label: "People",
        icon: <UserRound aria-hidden="true" size={16} />,
        permission: ["readContent", "writeContent", "manageOperations"],
      },
      {
        href: "/portal/households",
        label: "Households",
        icon: <House aria-hidden="true" size={16} />,
        permission: ["readContent", "writeContent"],
      },
      {
        href: "/portal/visits",
        label: "Visits",
        icon: <CalendarDays aria-hidden="true" size={16} />,
        permission: ["readContent", "writeContent"],
      },
    ],
  },
];

export function PortalLayout({
  activePath,
  access,
  displayName,
  children,
}: {
  activePath: string;
  access: AccessPermission[];
  displayName: string;
  children: ComponentChildren;
}) {
  const canAccessPeople = hasContentAccess(access) || access.includes("manageOperations");
  const canAccessReports = access.includes("viewReports");
  const canAccessFinancials = access.includes("manageFinancials");
  const canAccessAdmin =
    access.includes("manageOperations") ||
    access.includes("manageUsers") ||
    access.includes("manageSettings");
  const inPeople = isPeoplePath(activePath);
  const inReports = isReportPath(activePath);
  const inFinancials = isFinancialPath(activePath);
  const [reports, setReports] = useState<PublicReportDefinition[]>([]);
  const userMenuRef = useRef<HTMLDetailsElement>(null);
  const isHome = isPortalHomePath(activePath);
  const isPersonalPath = isPersonalPathname(activePath);

  useEffect(() => {
    const userMenu = userMenuRef.current;
    const closeOnOutsidePointer = (event: PointerEvent) => {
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
    let active = true;
    if (canAccessReports && inReports) {
      void (async () => {
        try {
          const catalog = await getReportsCatalog();
          if (active) {
            setReports(catalog.reports);
          }
        } catch {
          if (active) {
            setReports([]);
          }
        }
      })();
    } else {
      setReports([]);
    }
    return () => {
      active = false;
    };
  }, [activePath, canAccessReports, inReports]);

  const navigation =
    isHome || isPersonalPath
      ? []
      : inPeople
        ? peopleNavigation
        : inReports
          ? getReportsNavigation(reports)
          : inFinancials
            ? getFinancialNavigation()
            : getAdminNavigation(access);
  const initials = displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();

  return (
    <div class="flex min-h-screen flex-col bg-slate-100 text-slate-800">
      <header class="border-b border-slate-200 bg-white print:hidden">
        <div class="flex min-h-16 flex-wrap items-center gap-4 px-4 sm:px-6 lg:px-8">
          <a class="flex items-center gap-4 no-underline" href="/portal/">
            <BrandLockup compact />
            <span class="hidden h-8 border-l border-slate-200 sm:block" />
            <span class="text-sm font-semibold text-slate-600">Open Pantry</span>
          </a>
          {(canAccessPeople || canAccessReports || canAccessFinancials || canAccessAdmin) && (
            <nav
              aria-label="Main navigation"
              class="order-3 flex basis-full items-center gap-2 border-t border-slate-200 py-2 sm:order-none sm:ml-auto sm:basis-auto sm:border-0 sm:py-0"
            >
              {canAccessPeople && (
                <MainNavigationLink active={inPeople} href="/portal/people" label="People">
                  <UserRound aria-hidden="true" size={20} strokeWidth={1.8} />
                </MainNavigationLink>
              )}
              {canAccessReports && (
                <MainNavigationLink active={inReports} href="/portal/reports" label="Reports">
                  <BarChart3 aria-hidden="true" size={20} strokeWidth={1.8} />
                </MainNavigationLink>
              )}
              {canAccessFinancials && (
                <MainNavigationLink
                  active={inFinancials}
                  href="/portal/financials"
                  label="Financials"
                >
                  <Landmark aria-hidden="true" size={20} strokeWidth={1.8} />
                </MainNavigationLink>
              )}
              {canAccessAdmin && (
                <MainNavigationLink
                  active={!inPeople && !inReports && !inFinancials && !isHome && !isPersonalPath}
                  href="/portal/admin"
                  label="Admin"
                >
                  <ShieldCheck aria-hidden="true" size={20} strokeWidth={1.8} />
                </MainNavigationLink>
              )}
            </nav>
          )}
          <details class="relative ml-auto sm:ml-0" ref={userMenuRef}>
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
              aria-label={`${inPeople ? "People" : inReports ? "Reports" : inFinancials ? "Financials" : "Admin"} section navigation`}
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
          <div class="mx-auto max-w-5xl space-y-8 print:max-w-none print:space-y-4">{children}</div>
        </main>
      </div>
    </div>
  );
}

function MainNavigationLink({
  active,
  children,
  href,
  label,
}: {
  active: boolean;
  children: ComponentChildren;
  href: string;
  label: string;
}) {
  return (
    <a
      aria-current={active ? "page" : undefined}
      class={`inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors ${active ? "text-slate-950 underline decoration-2 underline-offset-4" : "text-slate-700 no-underline hover:bg-slate-100 hover:text-slate-950"}`}
      href={href}
    >
      {children}
      {label}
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
  return ["/portal/people", "/portal/households", "/portal/visits"].some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

function isReportPath(path: string) {
  return path === "/portal/reports" || path.startsWith("/portal/reports/");
}

function isFinancialPath(path: string) {
  return path === "/portal/financials" || path.startsWith("/portal/financials/");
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
          href: "/portal/service-categories",
          label: "Service categories",
          icon: <Tag aria-hidden="true" size={16} />,
        },
        {
          href: "/portal/services",
          label: "Service types",
          icon: <HeartHandshake aria-hidden="true" size={16} />,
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
