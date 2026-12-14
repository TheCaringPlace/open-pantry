import RouterComponent, { Route } from "preact-router";
import { useEffect, useState } from "preact/hooks";
import {
  ErrorContent,
  applyColorMode,
  Notice,
  SignInForm,
  useIdentity,
} from "@thecaringplace/open-pantry-ui";
import type { AccessPermission } from "@thecaringplace/open-pantry-contracts";
import { PortalLayout } from "./components/PortalLayout.js";
import { PantryQueryProvider } from "@thecaringplace/open-pantry-query";
import { lazyPage } from "./components/LazyPage.js";
import { ToastProvider } from "./components/ToastProvider.js";
import { IdentityPage } from "./pages/IdentityPage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";
import type { PersonTab } from "./people/personPaths.js";
// oxlint-disable-next-line import/no-unassigned-import -- Vite bundles the shared Tailwind stylesheet.
import "@thecaringplace/open-pantry-ui/style.css";

const BrandingPage = lazyPage(() => import("./branding/BrandingPage.js"));
const ConfigurationTransferPage = lazyPage(
  () => import("./configuration/ConfigurationTransferPage.js"),
);
const AccessTokensPage = lazyPage(() => import("./access-tokens/AccessTokensPage.js"));
const IncomeBandsPage = lazyPage(() => import("./income-bands/IncomeBandsPage.js"));
const RoleAccessPage = lazyPage(() =>
  import("./role-access/RoleAccessPage.js").then(({ RoleAccessPage: Page }) => ({ default: Page })),
);
const FieldCatalogPage = lazyPage(() => import("./fields/FieldCatalogPage.js"));
const ReportsSettingsPage = lazyPage(() => import("./reports/ReportsSettingsPage.js"));
const FinancialOverviewPage = lazyPage(() => import("./financials/FinancialOverviewPage.js"));
const FinancialBudgetsPage = lazyPage(() => import("./financials/FinancialBudgetsPage.js"));
const FinancialCategoriesPage = lazyPage(() => import("./financials/FinancialCategoriesPage.js"));
const FinancialSummariesPage = lazyPage(() => import("./financials/FinancialSummariesPage.js"));
const FacilitiesPage = lazyPage(() => import("./facilities/FacilitiesPage.js"));
const FacilityFormPage = lazyPage(() => import("./facilities/FacilityFormPage.js"));
const CampaignsPage = lazyPage(() => import("./campaigns/CampaignsPage.js"));
const CampaignFormPage = lazyPage(() => import("./campaigns/CampaignFormPage.js"));
const DonationsPage = lazyPage<{ campaignId?: string }>(
  () => import("./donations/DonationsPage.js"),
);
const DonationFormPage = lazyPage(() => import("./donations/DonationFormPage.js"));
const ServicesPage = lazyPage(() => import("./services/ServicesPage.js"));
const ServiceDefinitionFormPage = lazyPage(() => import("./services/ServiceDefinitionFormPage.js"));
const ServiceCategoriesPage = lazyPage(() => import("./services/ServiceCategoriesPage.js"));
const ServiceCategoryFormPage = lazyPage(() => import("./services/ServiceCategoryFormPage.js"));
const PeoplePage = lazyPage(() => import("./people/PeoplePage.js"));
const PersonCreateRoute = lazyPage(() =>
  import("./people/PersonRoutes.js").then(({ PersonCreateRoute: Page }) => ({ default: Page })),
);
const PersonDetailsRoute = lazyPage<
  {
    personId: string;
    visitId?: string;
    tab?: PersonTab;
  } & PersonRoutePermissions
>(() =>
  import("./people/PersonRoutes.js").then(({ PersonDetailsRoute: Page }) => ({ default: Page })),
);
const VisitsPage = lazyPage(() => import("./visits/VisitsPage.js"));
const VisitFormPage = lazyPage(() => import("./visits/VisitFormPage.js"));
const VolunteerSelfProfilePage = lazyPage<{ self?: boolean }>(
  () => import("./volunteers/VolunteerSelfProfilePage.js"),
);
const ReportsPage = lazyPage<{ reportId?: string; access: AccessPermission[] }>(
  () => import("./reports/ReportsPage.js"),
);
const AdminPage = lazyPage<{ access: AccessPermission[] }>(() => import("./admin/AdminPage.js"));
const PortalHomePage = lazyPage<{ access: AccessPermission[] }>(
  () => import("./home/PortalHomePage.js"),
);
const TimeEntriesPage = lazyPage<{
  canManageUsers?: boolean;
  canManageOperations?: boolean;
  canWriteContent: boolean;
  currentUserId: string;
  myTimeEntriesOnly?: boolean;
}>(() => import("./time-entries/TimeEntriesPage.js"));
const TimeEntryFormPage = lazyPage(() => import("./time-entries/TimeEntryFormPage.js"));
const LazyAccountsPage = lazyPage<{ canManageOperations: boolean; currentUserId: string }>(() =>
  import("./accounts/AccountsPage.js").then(({ AccountsPage: Page }) => ({ default: Page })),
);
const LazyCreateAccountPage = lazyPage<{ canManageOperations: boolean }>(() =>
  import("./accounts/CreateAccountPage.js").then(({ CreateAccountPage: Page }) => ({
    default: Page,
  })),
);
const LazyAccountDetailsPage = lazyPage<{
  accountId: string;
  canManageOperations: boolean;
  canManageUsers?: boolean;
  currentUserId: string;
  onUpdated?: () => void;
}>(() =>
  import("./accounts/AccountDetailsPage.js").then(({ AccountDetailsPage: Page }) => ({
    default: Page,
  })),
);
const SetPasswordPage = lazyPage(() => import("./pages/SetPasswordPage.js"));

type PersonRoutePermissions = {
  canManageOperations: boolean;
  canManageUsers: boolean;
  canManageFundraising: boolean;
  canReadContent: boolean;
  canWriteContent: boolean;
};

function UserListRoute({
  canManageOperations,
  currentUserId,
}: {
  canManageOperations: boolean;
  currentUserId: string;
}) {
  return (
    <LazyAccountsPage canManageOperations={canManageOperations} currentUserId={currentUserId} />
  );
}

function UserCreateRoute({ canManageOperations }: { canManageOperations: boolean }) {
  return <LazyCreateAccountPage canManageOperations={canManageOperations} />;
}

function UserDetailsRoute({
  userId,
  canManageOperations,
  canManageUsers,
  currentUserId,
}: {
  userId: string;
  canManageOperations: boolean;
  canManageUsers: boolean;
  currentUserId: string;
}) {
  return (
    <LazyAccountDetailsPage
      accountId={userId}
      canManageOperations={canManageOperations}
      canManageUsers={canManageUsers}
      currentUserId={currentUserId}
    />
  );
}

function UserProfileRoute({
  canManageOperations,
  canManageUsers,
  currentUserId,
  onUpdated,
}: {
  canManageOperations: boolean;
  canManageUsers: boolean;
  currentUserId: string;
  onUpdated: () => void;
}) {
  return (
    <LazyAccountDetailsPage
      accountId={currentUserId}
      canManageOperations={canManageOperations}
      canManageUsers={canManageUsers}
      currentUserId={currentUserId}
      onUpdated={onUpdated}
    />
  );
}

export default function App() {
  if (window.location.pathname === "/portal/set-password") {
    return <SetPasswordPage />;
  }
  return (
    <ToastProvider>
      <AuthenticatedPortalApp />
    </ToastProvider>
  );
}

function AuthenticatedPortalApp() {
  const [activePath, setActivePath] = useState(() => window.location.pathname);
  const { session, error, refresh } = useIdentity();

  useEffect(() => {
    applyColorMode(session?.authenticated ? session.user.colorMode : "system");
  }, [session]);

  if (!session) {
    return (
      <IdentityPage>
        {error ? (
          <Notice tone="warning">
            <ErrorContent error={error} />
          </Notice>
        ) : (
          <output class="text-slate-500">Checking sign-in status…</output>
        )}
      </IdentityPage>
    );
  }

  if (!session.authenticated) {
    return (
      <IdentityPage>
        {error && (
          <Notice tone="warning">
            <ErrorContent error={error} />
          </Notice>
        )}
        <SignInForm onAuthenticated={refresh} />
      </IdentityPage>
    );
  }

  const user = session.user;
  const canReadContent =
    user.access.includes("readContent") || user.access.includes("writeContent");
  const canWriteContent = user.access.includes("writeContent");
  const canManageOperations = user.access.includes("manageOperations");
  const canManageFundraising = user.access.includes("manageFundraising");
  const canManageUsers = user.access.includes("manageUsers");
  const canManageSettings = user.access.includes("manageSettings");
  const canAccessAdmin = canManageOperations || canManageUsers || canManageSettings;
  const displayName = user.name || user.email || user.id;

  if (isSelfServicePath(activePath)) {
    return (
      <PantryQueryProvider cacheScope={user.id}>
        <PortalLayout access={user.access} activePath={activePath} displayName={displayName}>
          {error && (
            <Notice tone="warning">
              <ErrorContent error={error} />
            </Notice>
          )}
          <RouterComponent
            onChange={({ url }) => {
              setActivePath(new URL(url, window.location.href).pathname);
              resetScrollOnRouteChange();
            }}
          >
            <Route
              component={UserProfileRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              currentUserId={user.id}
              onUpdated={refresh}
              path="/portal/profile"
            />
            <Route component={VolunteerSelfProfilePage} self path="/portal/my-volunteer" />
            <Route
              component={TimeEntriesPage}
              canManageOperations={canManageOperations}
              canWriteContent={false}
              currentUserId={user.id}
              myTimeEntriesOnly
              path="/portal/my-time-entries"
            />
            <Route
              component={TimeEntryFormPage}
              myTimeEntriesOnly
              path="/portal/my-time-entries/new"
            />
            <Route
              component={TimeEntryFormPage}
              myTimeEntriesOnly
              path="/portal/my-time-entries/:timeEntryId"
            />
            <Route component={NotFoundPage} default />
          </RouterComponent>
        </PortalLayout>
      </PantryQueryProvider>
    );
  }

  return (
    <PantryQueryProvider cacheScope={user.id}>
      <PortalLayout access={user.access} activePath={activePath} displayName={displayName}>
        {error && (
          <Notice tone="warning">
            <ErrorContent error={error} />
          </Notice>
        )}
        <RouterComponent
          onChange={({ url }) => {
            setActivePath(new URL(url, window.location.href).pathname);
            resetScrollOnRouteChange();
          }}
        >
          <Route component={PortalHomePage} access={user.access} path="/portal" />
          <Route component={PortalHomePage} access={user.access} path="/portal/" />
          {canAccessAdmin && (
            <Route component={AdminPage} access={user.access} path="/portal/admin" />
          )}
          {user.access.includes("viewReports") && (
            <Route component={ReportsPage} access={user.access} path="/portal/reports" />
          )}
          {user.access.includes("manageFinancials") && (
            <Route component={FinancialOverviewPage} path="/portal/financials" />
          )}
          {user.access.includes("manageFinancials") && (
            <Route component={FinancialBudgetsPage} path="/portal/financials/budget" />
          )}
          {user.access.includes("manageFinancials") && (
            <Route component={FinancialCategoriesPage} path="/portal/financials/settings" />
          )}
          {user.access.includes("manageFinancials") && (
            <Route component={FinancialSummariesPage} path="/portal/financials/summaries" />
          )}
          {user.access.includes("viewReports") && (
            <Route component={ReportsPage} access={user.access} path="/portal/reports/:reportId" />
          )}
          {canManageSettings && <Route component={BrandingPage} path="/portal/branding" />}
          {canManageSettings && (
            <Route component={ConfigurationTransferPage} path="/portal/configuration" />
          )}
          {canManageSettings && <Route component={IncomeBandsPage} path="/portal/income-bands" />}
          {canManageUsers && <Route component={RoleAccessPage} path="/portal/role-access" />}
          {canManageSettings && <Route component={FieldCatalogPage} path="/portal/fields" />}
          {canManageSettings && user.access.includes("viewReports") && (
            <Route component={ReportsSettingsPage} path="/portal/settings/reports" />
          )}
          {canManageUsers && (
            <Route
              component={UserListRoute}
              canManageOperations={canManageOperations}
              currentUserId={user.id}
              path="/portal/users"
            />
          )}
          {canManageUsers && (
            <Route
              component={UserCreateRoute}
              canManageOperations={canManageOperations}
              path="/portal/users/new"
            />
          )}
          <Route component={AccessTokensPage} path="/portal/access-tokens" />
          {canManageUsers && (
            <Route
              component={UserDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              currentUserId={user.id}
              path="/portal/users/:userId"
            />
          )}
          {canManageFundraising && <Route component={CampaignsPage} path="/portal/campaigns" />}
          {canManageFundraising && (
            <Route component={CampaignFormPage} path="/portal/campaigns/new" />
          )}
          {canManageFundraising && (
            <Route component={CampaignFormPage} path="/portal/campaigns/:campaignId" />
          )}
          {canManageFundraising && <Route component={DonationsPage} path="/portal/donations" />}
          {canManageFundraising && (
            <Route component={DonationFormPage} path="/portal/donations/new" />
          )}
          {canManageFundraising && (
            <Route component={DonationFormPage} path="/portal/donations/:donationId" />
          )}
          {canManageOperations && (
            <Route
              component={FacilitiesPage}
              canManageOperations={canManageOperations}
              path="/portal/facilities"
            />
          )}
          {canManageOperations && (
            <Route component={FacilityFormPage} path="/portal/facilities/new" />
          )}
          {canManageOperations && (
            <Route component={FacilityFormPage} path="/portal/facilities/:facilityId" />
          )}
          {canManageOperations && (
            <Route
              component={ServicesPage}
              canManageOperations={canManageOperations}
              path="/portal/services"
            />
          )}
          {canManageOperations && (
            <Route component={ServiceDefinitionFormPage} path="/portal/services/new" />
          )}
          {canManageOperations && (
            <Route
              component={ServiceDefinitionFormPage}
              path="/portal/services/:serviceDefinitionId"
            />
          )}
          {canManageOperations && (
            <Route
              component={ServiceCategoriesPage}
              canManageOperations={canManageOperations}
              path="/portal/service-categories"
            />
          )}
          {canManageOperations && (
            <Route component={ServiceCategoryFormPage} path="/portal/service-categories/new" />
          )}
          {canManageOperations && (
            <Route
              component={ServiceCategoryFormPage}
              path="/portal/service-categories/:categoryId"
            />
          )}
          {(canReadContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PeoplePage}
              canManageOperations={canManageOperations}
              canManageFundraising={canManageFundraising}
              canWriteContent={canWriteContent}
              path="/portal/people"
            />
          )}
          {(canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonCreateRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              path="/portal/people/new"
            />
          )}
          {(canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="visits"
              path="/portal/people/:personId/visits/:visitId"
            />
          )}
          {(canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="visits"
              path="/portal/people/:personId/visits"
            />
          )}
          {(canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="visit-history"
              path="/portal/people/:personId/visit-history"
            />
          )}
          {canManageUsers && canReadContent && canWriteContent && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="time-entries"
              path="/portal/people/:personId/time-entries"
            />
          )}
          {canManageFundraising && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="donations"
              path="/portal/people/:personId/donations"
            />
          )}
          {(canReadContent || canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="notes-files"
              path="/portal/people/:personId/notes-files"
            />
          )}
          {canManageOperations && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canManageFundraising={canManageFundraising}
              canReadContent={canReadContent}
              canWriteContent={canWriteContent}
              tab="badges"
              path="/portal/people/:personId/badges"
            />
          )}
          {(canReadContent || canWriteContent || canManageOperations || canManageFundraising) && (
            <Route
              component={PersonDetailsRoute}
              canManageOperations={canManageOperations}
              canManageUsers={canManageUsers}
              canReadContent={canReadContent || canManageFundraising}
              canWriteContent={canWriteContent}
              path="/portal/people/:personId"
            />
          )}
          {canReadContent && (
            <Route
              component={VisitsPage}
              canManageUsers={canManageUsers}
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              path="/portal/visits"
            />
          )}
          {canWriteContent && <Route component={VisitsPage} path="/portal/visits/new" />}
          {canReadContent && (
            <Route
              component={VisitFormPage}
              canManageOperations={canManageOperations}
              readOnly={!canWriteContent}
              path="/portal/visits/:visitId"
            />
          )}
          {canManageUsers && (
            <Route
              component={TimeEntriesPage}
              canManageUsers={canManageUsers}
              canManageOperations={canManageOperations}
              canWriteContent={canWriteContent}
              currentUserId={user.id}
              path="/portal/time-entries"
            />
          )}
          {canWriteContent && (
            <Route
              component={TimeEntryFormPage}
              canManageUsers={canManageUsers}
              currentUserId={user.id}
              path="/portal/time-entries/new"
            />
          )}
          {canWriteContent && (
            <Route
              component={TimeEntryFormPage}
              canManageUsers={canManageUsers}
              currentUserId={user.id}
              path="/portal/time-entries/:timeEntryId"
            />
          )}
          <Route component={NotFoundPage} default />
        </RouterComponent>
      </PortalLayout>
    </PantryQueryProvider>
  );
}

function resetScrollOnRouteChange() {
  window.scrollTo(0, 0);
}

function isSelfServicePath(path: string): boolean {
  const normalizedPath = path.replace(/\/+$/, "") || "/";
  return (
    normalizedPath === "/portal/profile" ||
    normalizedPath === "/portal/my-volunteer" ||
    normalizedPath === "/portal/my-time-entries" ||
    normalizedPath.startsWith("/portal/my-time-entries/")
  );
}
