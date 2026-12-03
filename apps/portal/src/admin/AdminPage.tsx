import type { ComponentChildren } from "preact";
import type { AccessPermission } from "@thecaringplace/open-pantry-contracts";
import {
  BriefcaseBusiness,
  Building2,
  Clock3,
  LockKeyhole,
  Settings,
  ContactRound,
  UserRound,
} from "lucide-preact";
import { PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";

const adminAreas: {
  title: string;
  description: string;
  href: string;
  permission: AccessPermission | AccessPermission[];
  icon: ComponentChildren;
}[] = [
  {
    title: "Volunteers",
    description: "Manage volunteer profiles and their operational details.",
    href: "/portal/volunteers",
    permission: "manageOperations",
    icon: <ContactRound aria-hidden="true" size={22} />,
  },
  {
    title: "Facilities",
    description: "Manage service locations and facility details.",
    href: "/portal/facilities",
    permission: "manageOperations",
    icon: <Building2 aria-hidden="true" size={22} />,
  },
  {
    title: "Services",
    description: "Manage service types and their categories.",
    href: "/portal/services",
    permission: "manageOperations",
    icon: <BriefcaseBusiness aria-hidden="true" size={22} />,
  },
  {
    title: "Time entries",
    description: "Review and manage volunteer time entries.",
    href: "/portal/time-entries",
    permission: "manageUsers",
    icon: <Clock3 aria-hidden="true" size={22} />,
  },
  {
    title: "Users",
    description: "Manage user profiles, roles, and access.",
    href: "/portal/users",
    permission: "manageUsers",
    icon: <UserRound aria-hidden="true" size={22} />,
  },
  {
    title: "Roles & permissions",
    description: "Configure the permissions granted to each user role.",
    href: "/portal/role-access",
    permission: "manageUsers",
    icon: <LockKeyhole aria-hidden="true" size={22} />,
  },
  {
    title: "Settings",
    description: "Configure branding, fields, and income bands.",
    href: "/portal/branding",
    permission: "manageSettings",
    icon: <Settings aria-hidden="true" size={22} />,
  },
];

export default function AdminPage({ access }: { access: AccessPermission[] }) {
  const areas = adminAreas.filter((area) => {
    const permissions = Array.isArray(area.permission) ? area.permission : [area.permission];
    return permissions.some(
      (permission) =>
        access.includes(permission) ||
        (permission === "readContent" && access.includes("writeContent")),
    );
  });
  return (
    <>
      <PageHeading title="Admin" />
      <section aria-labelledby="admin-intro" class="space-y-5">
        <div>
          <h2 class="text-xl font-semibold text-slate-900" id="admin-intro">
            Administration
          </h2>
          <p class="mt-1 max-w-3xl text-sm text-slate-600">
            Manage the services, operations, users, and settings that support client services.
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {areas.map((area) => (
            <AdminCard class="flex h-full flex-col" key={area.href}>
              <h3 class="flex items-center gap-3 text-lg font-semibold text-slate-900">
                <span class="text-brand-primary">{area.icon}</span>
                {area.title}
              </h3>
              <p class="mt-2 flex-1 text-sm leading-6 text-slate-600">{area.description}</p>
              <div class="mt-5 self-start">
                <PrimaryActionLink href={area.href}>
                  {`Manage ${area.title.toLowerCase()}`}
                </PrimaryActionLink>
              </div>
            </AdminCard>
          ))}
        </div>
      </section>
    </>
  );
}
