import { ActionLink, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { usePortalAuth } from "../auth/PortalAuthContext.js";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { PaginationControls } from "../components/PaginationControls.js";
import { usePagedData } from "../components/usePagedData.js";
import { listMyOrders } from "./api.js";

const visitDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function MyOrdersPage() {
  const { user } = usePortalAuth();
  const orders = usePagedData(["order-history", user.id], listMyOrders);
  return (
    <>
      <PageHeading
        title="My orders"
        action={<ActionLink href="/portal/orders/new">New order</ActionLink>}
      />
      <AdminCard class="max-w-4xl space-y-3">
        {orders.error && <ErrorNotice error={orders.error} />}
        {orders.loading && <output>Loading orders…</output>}
        {!orders.loading && !orders.error && !orders.items.length && (
          <p>You don’t have any saved or completed orders yet.</p>
        )}
        {!orders.error && orders.items.length > 0 && (
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <caption class="sr-only">Your in-progress and completed orders</caption>
              <thead class="border-b border-slate-200">
                <tr>
                  <th scope="col" class="px-2 py-2">
                    Client
                  </th>
                  <th scope="col" class="px-2 py-2">
                    Location
                  </th>
                  <th scope="col" class="px-2 py-2">
                    Visit date
                  </th>
                  <th scope="col" class="px-2 py-2">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200">
                {orders.items.map(
                  ({ id, clientId, clientName, facilityName, occurredAt, status }) => {
                    const inProgress = status === "in_progress";
                    const href = inProgress
                      ? `/portal/orders/new?${new URLSearchParams({ clientId, visitId: id, stage: "gather" })}`
                      : `/portal/visits/${encodeURIComponent(id)}`;
                    return (
                      <tr key={id}>
                        <td class="px-2 py-3">
                          <a class="font-semibold underline underline-offset-2" href={href}>
                            {clientName || (inProgress ? "Resume order" : "View order")}
                          </a>
                        </td>
                        <td class="px-2 py-3">{facilityName ?? "Location unavailable"}</td>
                        <td class="px-2 py-3">
                          <time dateTime={occurredAt}>
                            {visitDate.format(new Date(occurredAt))}
                          </time>
                        </td>
                        <td class="px-2 py-3">{inProgress ? "In progress" : "Completed"}</td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          </div>
        )}
        {(orders.hasPrevious || orders.hasNext) && (
          <PaginationControls
            page={orders.page}
            hasPrevious={orders.hasPrevious}
            hasNext={orders.hasNext}
            loading={orders.loading}
            onPrevious={orders.previous}
            onNext={orders.next}
          />
        )}
      </AdminCard>
    </>
  );
}
