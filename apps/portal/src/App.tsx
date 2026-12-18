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
              <Route component={UserProfileRoute} onUpdated={refresh} path="/portal/profile" />
              <Route component={VolunteerSelfProfilePage} self path="/portal/my-volunteer" />
              <Route component={TimeEntriesPage} myTimeEntriesOnly path="/portal/my-time-entries" />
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
            <Route component={PortalHomePage} path="/portal" />
            <Route component={PortalHomePage} path="/portal/" />
            {canAccessAdmin && <Route component={AdminPage} path="/portal/admin" />}
            {routesWhen(
              user.access.includes("viewReports"),
              <Route component={ReportsPage} path="/portal/reports" />,
              <Route component={ReportsPage} path="/portal/reports/:reportId" />,
            )}
            {routesWhen(
              user.access.includes("manageFinancials"),
              <Route component={FinancialOverviewPage} path="/portal/financials" />,
              <Route component={FinancialBudgetsPage} path="/portal/financials/budget" />,
              <Route component={FinancialCategoriesPage} path="/portal/financials/settings" />,
              <Route component={FinancialSummariesPage} path="/portal/financials/summaries" />,
            )}
            {routesWhen(
              canManageSettings,
              <Route component={BrandingPage} path="/portal/branding" />,
              <Route component={ConfigurationTransferPage} path="/portal/configuration" />,
              <Route component={IncomeBandsPage} path="/portal/income-bands" />,
              <Route component={FieldCatalogPage} path="/portal/fields" />,
            )}
            {canManageSettings && user.access.includes("viewReports") && (
              <Route component={ReportsSettingsPage} path="/portal/settings/reports" />
            )}
            {routesWhen(
              canManageUsers,
              <Route component={RoleAccessPage} path="/portal/role-access" />,
              <Route component={UserListRoute} path="/portal/users" />,
              <Route component={UserCreateRoute} path="/portal/users/new" />,
              <Route component={UserDetailsRoute} path="/portal/users/:userId" />,
              <Route component={TimeEntriesPage} path="/portal/time-entries" />,
            )}
            <Route component={AccessTokensPage} path="/portal/access-tokens" />
            {routesWhen(
              canManageFundraising,
              <Route component={CampaignsPage} path="/portal/campaigns" />,
              <Route component={CampaignFormPage} path="/portal/campaigns/new" />,
              <Route component={CampaignFormPage} path="/portal/campaigns/:campaignId" />,
              <Route component={DonationsPage} path="/portal/donations" />,
              <Route component={DonationFormPage} path="/portal/donations/new" />,
              <Route component={DonationFormPage} path="/portal/donations/:donationId" />,
              <Route
                component={PersonDetailsRoute}
                tab="donations"
                path="/portal/people/:personId/donations"
              />,
            )}
            {routesWhen(
              canManageOperations,
              <Route component={FacilitiesPage} path="/portal/facilities" />,
              <Route component={FacilityFormPage} path="/portal/facilities/new" />,
              <Route component={FacilityFormPage} path="/portal/facilities/:facilityId" />,
              <Route
                component={FacilityFormPage}
                section="services"
                path="/portal/facilities/:facilityId/services"
              />,
              <Route component={ServicesPage} path="/portal/services" />,
              <Route component={ServiceDefinitionFormPage} path="/portal/services/new" />,
              <Route
                component={ServiceDefinitionFormPage}
                path="/portal/services/:serviceDefinitionId"
              />,
              <Route component={ServiceCategoriesPage} path="/portal/service-categories" />,
              <Route component={ServiceCategoryFormPage} path="/portal/service-categories/new" />,
              <Route
                component={ServiceCategoryFormPage}
                path="/portal/service-categories/:categoryId"
              />,
              <Route
                component={PersonDetailsRoute}
                tab="badges"
                path="/portal/people/:personId/badges"
              />,
            )}
            {routesWhen(
              canWriteContent,
              <Route component={OrdersPage} path="/portal/orders" />,
              <Route component={OrdersPage} path="/portal/orders/new" />,
              <Route component={MyOrdersPage} path="/portal/orders/history" />,
              <Route component={OrdersPage} path="/portal/orders/:visitId" />,
            )}
            {routesWhen(
              canManageOperations,
              <Route component={ProductCategoriesPage} path="/portal/product-categories" />,
              <Route component={OrderFormsPage} path="/portal/order-forms" />,
              <Route component={ProductsPage} path="/portal/products" />,
            )}
            {routesWhen(
              canReadContent,
              <Route component={PeoplePage} path="/portal/people" />,
              <Route
                component={PersonDetailsRoute}
                tab="notes-files"
                path="/portal/people/:personId/notes-files"
              />,
              <Route component={VisitsPage} path="/portal/visits" />,
              <Route component={VisitFormPage} path="/portal/visits/:visitId" />,
              <Route component={PersonDetailsRoute} path="/portal/people/:personId" />,
            )}
            {routesWhen(
              canWriteContent,
              <Route component={PersonCreateRoute} path="/portal/people/new" />,
              <Route component={VisitFormPage} path="/portal/people/:personId/visits/new" />,
              <Route
                component={PersonDetailsRoute}
                tab="visits"
                path="/portal/people/:personId/visits/:visitId"
              />,
              <Route component={TimeEntryFormPage} path="/portal/time-entries/new" />,
              <Route component={TimeEntryFormPage} path="/portal/time-entries/:timeEntryId" />,
            )}
            {routesWhen(
              canWriteContent || canManageOperations,
              <Route
                component={PersonDetailsRoute}
                tab="visits"
                path="/portal/people/:personId/visits"
              />,
              <Route
                component={PersonDetailsRoute}
                tab="visit-history"
                path="/portal/people/:personId/visit-history"
              />,
            )}
            {canManageUsers && canReadContent && (
              <Route
                component={PersonDetailsRoute}
                tab="time-entries"
                path="/portal/people/:personId/time-entries"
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
    normalizedPath === "/portal/profile" ||
    normalizedPath === "/portal/my-volunteer" ||
    normalizedPath === "/portal/my-time-entries" ||
    normalizedPath.startsWith("/portal/my-time-entries/")
  );
}
