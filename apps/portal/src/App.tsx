import RouterComponent, { Route } from "preact-router";
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import {
  ErrorContent,
  applyColorMode,
  Notice,
  SignInForm,
  useIdentity,
} from "@thecaringplace/open-pantry-ui";
import { PortalLayout } from "./components/PortalLayout.js";
import { PantryQueryProvider } from "@thecaringplace/open-pantry-query";
import { lazyPage } from "./components/LazyPage.js";
import { ToastProvider } from "./components/ToastProvider.js";
import { IdentityPage } from "./pages/IdentityPage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";
import type { PersonTab } from "./people/personPaths.js";
import { PortalAuthProvider, usePortalAuth } from "./auth/PortalAuthContext.js";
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
const PersonDetailsRoute = lazyPage<{ personId: string; visitId?: string; tab?: PersonTab }>(() =>
  import("./people/PersonRoutes.js").then(({ PersonDetailsRoute: Page }) => ({ default: Page })),
);
const VisitsPage = lazyPage(() => import("./visits/VisitsPage.js"));
const VisitFormPage = lazyPage<{ visitId?: string; personId?: string }>(
  () => import("./visits/VisitFormPage.js"),
);
const OrdersPage = lazyPage(() => import("./orders/OrdersPage.js"));
const MyOrdersPage = lazyPage(() => import("./orders/MyOrdersPage.js"));
const ProductCategoriesPage = lazyPage(() => import("./orders/ProductCategoriesPage.js"));
const OrderFormsPage = lazyPage(() => import("./orders/OrderFormsPage.js"));
const ProductsPage = lazyPage(() => import("./orders/ProductsPage.js"));
const VolunteerSelfProfilePage = lazyPage<{ self?: boolean }>(
  () => import("./volunteers/VolunteerSelfProfilePage.js"),
);
const ReportsPage = lazyPage<{ reportId?: string }>(() => import("./reports/ReportsPage.js"));
const AdminPage = lazyPage(() => import("./admin/AdminPage.js"));
const PortalHomePage = lazyPage(() => import("./home/PortalHomePage.js"));
const TimeEntriesPage = lazyPage<{ myTimeEntriesOnly?: boolean }>(
  () => import("./time-entries/TimeEntriesPage.js"),
);
const TimeEntryFormPage = lazyPage(() => import("./time-entries/TimeEntryFormPage.js"));
const LazyAccountsPage = lazyPage(() =>
  import("./accounts/AccountsPage.js").then(({ AccountsPage: Page }) => ({ default: Page })),
);
const LazyCreateAccountPage = lazyPage(() =>
  import("./accounts/CreateAccountPage.js").then(({ CreateAccountPage: Page }) => ({
    default: Page,
  })),
);
const LazyAccountDetailsPage = lazyPage<{
  accountId: string;
  onUpdated?: () => void;
}>(() =>
  import("./accounts/AccountDetailsPage.js").then(({ AccountDetailsPage: Page }) => ({
    default: Page,
  })),
);
const SetPasswordPage = lazyPage(() => import("./pages/SetPasswordPage.js"));

function UserListRoute() {
  return <LazyAccountsPage />;
}

function UserCreateRoute() {
  return <LazyCreateAccountPage />;
}

function UserDetailsRoute({ userId }: { userId: string }) {
  return <LazyAccountDetailsPage accountId={userId} />;
}

function UserProfileRoute({ onUpdated }: { onUpdated: () => void }) {
  const { user } = usePortalAuth();
  return <LazyAccountDetailsPage accountId={user.id} onUpdated={onUpdated} />;
}

export default function App() {
  if (window.location.pathname === "/set-password") {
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

  if (!session.authenticated || error) {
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
  if (isSelfServicePath(activePath)) {
    return (
      <PortalAuthProvider user={user}>
        <PantryQueryProvider cacheScope={user.id}>
          <PortalLayout activePath={activePath}>
            <RouterComponent
              onChange={({ url }) => {
                setActivePath(new URL(url, window.location.href).pathname);
                resetScrollOnRouteChange();
              }}
            >
              <Route component={UserProfileRoute} onUpdated={refresh} path="/me" />
              <Route component={VolunteerSelfProfilePage} self path="/me/volunteer" />
              <Route component={TimeEntriesPage} myTimeEntriesOnly path="/me/time-entries" />
              <Route component={TimeEntryFormPage} myTimeEntriesOnly path="/me/time-entries/new" />
              <Route
                component={TimeEntryFormPage}
                myTimeEntriesOnly
                path="/me/time-entries/:timeEntryId"
              />
              <Route component={NotFoundPage} default />
            </RouterComponent>
          </PortalLayout>
        </PantryQueryProvider>
      </PortalAuthProvider>
    );
  }

  return (
    <PortalAuthProvider user={user}>
      <PantryQueryProvider cacheScope={user.id}>
        <PortalLayout activePath={activePath}>
          <RouterComponent
            onChange={({ url }) => {
              setActivePath(new URL(url, window.location.href).pathname);
              resetScrollOnRouteChange();
            }}
          >
            <Route component={PortalHomePage} path="/" />
            {canAccessAdmin && <Route component={AdminPage} path="/admin" />}
            {routesWhen(
              user.access.includes("viewReports"),
              <Route component={ReportsPage} path="/reports" />,
              <Route component={ReportsPage} path="/reports/:reportId" />,
            )}
            {routesWhen(
              user.access.includes("manageFinancials"),
              <Route component={FinancialOverviewPage} path="/finance" />,
              <Route component={FinancialBudgetsPage} path="/finance/budgets" />,
              <Route component={FinancialCategoriesPage} path="/finance/categories" />,
              <Route component={FinancialSummariesPage} path="/finance/summaries" />,
            )}
            {routesWhen(
              canManageSettings,
              <Route component={BrandingPage} path="/settings/branding" />,
              <Route component={ConfigurationTransferPage} path="/settings/import-export" />,
              <Route component={IncomeBandsPage} path="/settings/income-bands" />,
              <Route component={FieldCatalogPage} path="/settings/fields" />,
            )}
            {canManageSettings && user.access.includes("viewReports") && (
              <Route component={ReportsSettingsPage} path="/settings/reports" />
            )}
            {routesWhen(
              canManageUsers,
              <Route component={RoleAccessPage} path="/settings/roles" />,
              <Route component={UserListRoute} path="/users" />,
              <Route component={UserCreateRoute} path="/users/new" />,
              <Route component={UserDetailsRoute} path="/users/:userId" />,
              <Route component={TimeEntriesPage} path="/time-entries" />,
            )}
            <Route component={AccessTokensPage} path="/account/access-tokens" />
            {routesWhen(
              canManageFundraising,
              <Route component={CampaignsPage} path="/fundraising/campaigns" />,
              <Route component={CampaignFormPage} path="/fundraising/campaigns/new" />,
              <Route component={CampaignFormPage} path="/fundraising/campaigns/:campaignId" />,
              <Route component={DonationsPage} path="/fundraising/donations" />,
              <Route component={DonationFormPage} path="/fundraising/donations/new" />,
              <Route component={DonationFormPage} path="/fundraising/donations/:donationId" />,
              <Route
                component={PersonDetailsRoute}
                tab="donations"
                path="/people/:personId/donations"
              />,
            )}
            {routesWhen(
              canManageOperations,
              <Route component={FacilitiesPage} path="/operations/facilities" />,
              <Route component={FacilityFormPage} path="/operations/facilities/new" />,
              <Route component={FacilityFormPage} path="/operations/facilities/:facilityId" />,
              <Route
                component={FacilityFormPage}
                section="services"
                path="/operations/facilities/:facilityId/services"
              />,
              <Route component={ServicesPage} path="/operations/services" />,
              <Route component={ServiceDefinitionFormPage} path="/operations/services/new" />,
              <Route
                component={ServiceDefinitionFormPage}
                path="/operations/services/:serviceDefinitionId"
              />,
              <Route component={ServiceCategoriesPage} path="/operations/service-categories" />,
              <Route
                component={ServiceCategoryFormPage}
                path="/operations/service-categories/new"
              />,
              <Route
                component={ServiceCategoryFormPage}
                path="/operations/service-categories/:categoryId"
              />,
              <Route component={PersonDetailsRoute} tab="badges" path="/people/:personId/badges" />,
            )}
            {routesWhen(
              canWriteContent,
              <Route component={OrdersPage} path="/orders" />,
              <Route component={OrdersPage} path="/orders/new" />,
              <Route component={MyOrdersPage} path="/me/orders" />,
              <Route component={OrdersPage} path="/orders/:visitId" />,
            )}
            {routesWhen(
              canManageOperations,
              <Route component={ProductCategoriesPage} path="/inventory/product-categories" />,
              <Route component={OrderFormsPage} path="/orders/forms" />,
              <Route component={ProductsPage} path="/inventory/products" />,
            )}
            {routesWhen(
              canReadContent,
              <Route component={PeoplePage} path="/people" />,
              <Route
                component={PersonDetailsRoute}
                tab="notes-files"
                path="/people/:personId/notes-and-files"
              />,
              <Route component={VisitsPage} path="/visits" />,
              <Route component={VisitFormPage} path="/visits/:visitId" />,
              <Route component={PersonDetailsRoute} path="/people/:personId" />,
            )}
            {routesWhen(
              canWriteContent,
              <Route component={PersonCreateRoute} path="/people/new" />,
              <Route component={VisitFormPage} path="/people/:personId/visits/new" />,
              <Route
                component={PersonDetailsRoute}
                tab="visits"
                path="/people/:personId/visits/:visitId"
              />,
              <Route component={VisitsPage} path="/visits/new" />,
              <Route component={TimeEntryFormPage} path="/time-entries/new" />,
              <Route component={TimeEntryFormPage} path="/time-entries/:timeEntryId" />,
            )}
            {routesWhen(
              canWriteContent || canManageOperations,
              <Route component={PersonDetailsRoute} tab="visits" path="/people/:personId/visits" />,
              <Route
                component={PersonDetailsRoute}
                tab="visit-history"
                path="/people/:personId/visits/history"
              />,
            )}
            {canManageUsers && canReadContent && (
              <Route
                component={PersonDetailsRoute}
                tab="time-entries"
                path="/people/:personId/time-entries"
              />
            )}
            <Route component={NotFoundPage} default />
          </RouterComponent>
        </PortalLayout>
      </PantryQueryProvider>
    </PortalAuthProvider>
  );
}

function routesWhen(enabled: boolean, ...routes: VNode[]): VNode[] | null {
  return enabled ? routes : null;
}

function resetScrollOnRouteChange() {
  window.scrollTo(0, 0);
}

function isSelfServicePath(path: string): boolean {
  const normalizedPath = path.replace(/\/+$/, "") || "/";
  return (
    normalizedPath === "/me" ||
    normalizedPath === "/me/volunteer" ||
    normalizedPath === "/me/time-entries" ||
    normalizedPath.startsWith("/me/time-entries/")
  );
}
