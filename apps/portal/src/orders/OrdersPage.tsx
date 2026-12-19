import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { route } from "preact-router";
import { ChevronDown, X } from "lucide-preact";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import {
  completeOrderSchema,
  maxOrderLineQuantity,
  orderCategoryLimit,
  productSelectionLimit,
  resolveCustomField,
  summarizeOrderFields,
  formatName,
  type CompleteOrder,
  type CustomFields,
  type Person,
  type Visit,
} from "@thecaringplace/open-pantry-contracts";
import {
  ActionLink,
  Button,
  ConfiguredCustomFields,
  Notice,
  ErrorNotice,
} from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { PeopleSearch } from "../people/PeopleSearch.js";
import PersonFormPage from "../people/PersonFormPage.js";
import { getPerson } from "../people/api.js";
import { getVisit, listVisits } from "../visits/api.js";
import { OrderVisitEligibility } from "./OrderVisitEligibility.js";
import {
  completeOrder,
  getOpenOrderVisit,
  getOrderDraft,
  getOrderLocationsWithForms,
  getOrderSetup,
  saveOrderDraft,
} from "./api.js";
import { OrderVisitStep } from "./OrderVisitStep.js";
import {
  OrderField,
  OrderLocationField,
  OrderQuantity,
  orderInputClass,
  stockStatusLabels,
} from "./order-fields.js";

type WriteInDraft = { id: string; categoryId: string; name: string; quantity: number };
const orderSteps = ["Find client", "Confirm visit", "Take order", "Gather order", "Complete order"];
type SavedVisitStage = "confirm" | "gather" | "complete";
const ordersPath = "/orders";
const newOrderPath = `${ordersPath}/new`;

function navigateOrder(values: Record<string, string | undefined>, replace = false) {
  const visitId = values.visitId;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (key === "visitId" || (visitId && key === "clientId")) {
      continue;
    }
    if (value || (value === "" && (key === "formId" || key === "familySizeOptionId"))) {
      params.set(key, value);
    }
  }
  const path = visitId ? `${ordersPath}/${encodeURIComponent(visitId)}` : newOrderPath;
  route(params.size ? `${path}?${params}` : path, replace);
}

export default function OrdersPage({
  clientId = "",
  draftId = "",
  previousVisitId = "",
  visitId = "",
  facilityId = "",
  formId,
  familySizeOptionId,
  newClient = "",
  stage = "",
}: {
  clientId?: string;
  draftId?: string;
  previousVisitId?: string;
  visitId?: string;
  facilityId?: string;
  formId?: string;
  familySizeOptionId?: string;
  newClient?: string;
  stage?: string;
}) {
  const queryClient = useQueryClient();
  const newVisitOccurredAt = useMemo(() => new Date().toISOString(), []);
  const visit = useQuery({
    queryKey: ["visits", visitId],
    queryFn: () => getVisit(visitId),
    enabled: Boolean(visitId),
  });
  const orderClientId = clientId || visit.data?.clientId || "";
  const openVisit = useQuery({
    queryKey: ["open-order-visit", clientId],
    queryFn: () => getOpenOrderVisit(clientId),
    enabled: Boolean(clientId && !visitId && !draftId),
    staleTime: 0,
  });
  const client = useQuery({
    queryKey: ["people", "clients", orderClientId],
    queryFn: () => getPerson(orderClientId),
    enabled: Boolean(orderClientId),
  });
  const draft = useQuery({
    queryKey: ["order-drafts", visitId],
    queryFn: () => getOrderDraft(visitId),
    enabled: Boolean(visitId && visit.data?.status === "in_progress"),
  });
  const previous = useQuery({
    queryKey: ["visits", "order-source", clientId, previousVisitId],
    queryFn: async () =>
      previousVisitId
        ? getVisit(previousVisitId)
        : ((
            await listVisits({
              clientId,
              cursor: null,
              search: null,
              sortBy: "occurredAt",
              sortDirection: "desc",
              pageSize: 1,
            })
          ).items[0] ?? null),
    enabled: Boolean(clientId && !visitId && draftId),
  });
  const error =
    client.error ?? (visitId ? (visit.error ?? draft.error) : (openVisit.error ?? previous.error));
  const loading = Boolean(
    (visitId && visit.isLoading) ||
    (orderClientId && (client.isPending || draft.isLoading)) ||
    (clientId && (openVisit.isFetching || previous.isLoading)),
  );
  const selectedClient = client.data;
  const savedVisit = visit.data;
  const savedDraft = draft.data?.draft ?? undefined;
  const confirmingSavedVisit = stage === "confirm" && !savedVisit?.order;
  const fulfillmentStage =
    savedDraft && (stage === "gather" || stage === "complete") ? stage : undefined;
  const step =
    Number(Boolean(orderClientId)) +
    Number(Boolean(orderClientId && visitId && !confirmingSavedVisit)) +
    Number(Boolean(savedVisit?.order || fulfillmentStage)) +
    Number(Boolean(savedVisit?.order || fulfillmentStage === "complete"));
  const source = previous.data;
  const candidate = !draftId ? openVisit.data?.visit : undefined;
  useEffect(() => {
    if (
      clientId &&
      !visitId &&
      !draftId &&
      !openVisit.isFetching &&
      openVisit.data?.visit === null
    ) {
      navigateOrder({ clientId, draftId: crypto.randomUUID() }, true);
    }
  }, [clientId, visitId, draftId, openVisit.isFetching, openVisit.data]);
  const wrongClient =
    selectedClient &&
    (!selectedClient.roles.includes("client") ||
      (savedVisit && clientId && savedVisit.clientId !== clientId) ||
      (source && clientId && source.clientId !== clientId));
  const pageTitle =
    selectedClient && (visitId || draftId)
      ? `Order for ${formatName(selectedClient)}`
      : "New order";

  return (
    <div class="space-y-5">
      <PageHeading title={pageTitle} />
      <ol
        aria-label="Order progress"
        class="grid grid-cols-2 gap-3 border-b border-slate-200 pb-4 sm:grid-cols-5"
      >
        {orderSteps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            class={`flex flex-wrap items-center gap-2 text-sm ${index === step ? "font-semibold text-slate-900" : "text-slate-600"}`}
          >
            <span
              aria-hidden="true"
              class={`grid size-7 place-items-center rounded-full ${index === step ? "bg-brand-primary text-white" : "bg-slate-100"}`}
            >
              {index + 1}
            </span>
            {label}
          </li>
        ))}
      </ol>
      {!orderClientId && !visitId && newClient === "true" && (
        <PersonFormPage
          createClientForOrder={{
            cancelHref: newOrderPath,
            onCreated: ({ id }) => navigateOrder({ clientId: id }, true),
          }}
        />
      )}
      <div key="find-client" hidden={Boolean(orderClientId || visitId || newClient === "true")}>
        <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <PeopleSearch
            title="Find a client"
            description="Search by name, email, phone, or client ID to start an order."
            placeholder="Enter a name or client ID"
            type="client"
            renderResultAction={({ id, name }) => (
              <Button
                aria-label={`Start order for ${name}`}
                onClick={() => navigateOrder({ clientId: id })}
                type="button"
                variant="secondary"
              >
                Start order
              </Button>
            )}
          />
          <section aria-labelledby="new-order-client" class="space-y-4">
            <div>
              <h2 class="text-xl font-semibold text-slate-900" id="new-order-client">
                New client
              </h2>
              <p class="mt-1 text-sm text-slate-600">
                Create a client record to start their order.
              </p>
            </div>
            <AdminCard>
              <ActionLink href={`${newOrderPath}?newClient=true`}>Add client</ActionLink>
            </AdminCard>
          </section>
        </div>
      </div>
      {loading && <output>Loading client and visit…</output>}
      {error && <ErrorNotice error={error} />}
      {(wrongClient || error) && (
        <div class="flex justify-start">
          <ActionLink href={newOrderPath}>Find another client</ActionLink>
        </div>
      )}
      {!wrongClient &&
        !error &&
        !loading &&
        selectedClient &&
        !visitId &&
        (candidate || source !== undefined) && (
          <section class="space-y-4" aria-labelledby="confirm-order-visit">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-3">
                <h2 class="text-xl font-semibold" id="confirm-order-visit">
                  Confirm visit for {formatName(selectedClient)}
                </h2>
                <OrderVisitEligibility
                  clientId={orderClientId}
                  occurredAt={candidate?.occurredAt ?? newVisitOccurredAt}
                />
              </div>
            </div>
            {candidate && (
              <AdminCard class="space-y-4">
                <h3 class="font-semibold">This client already has a visit in progress</h3>
                <p class="text-slate-600">
                  Visit started {new Date(candidate.occurredAt).toLocaleString()}. Do you want to
                  use it for this order?
                </p>
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <ActionLink href={newOrderPath}>Back to find client</ActionLink>
                  <div class="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => navigateOrder({ clientId, draftId: crypto.randomUUID() })}
                    >
                      Start a new visit
                    </Button>
                    <Button
                      type="button"
                      onClick={() =>
                        navigateOrder({
                          clientId,
                          visitId: candidate.id,
                          stage: candidate.hasDraft ? "gather" : "",
                        })
                      }
                    >
                      {candidate.hasDraft ? "Resume in-progress order" : "Add order to this visit"}
                    </Button>
                  </div>
                </div>
              </AdminCard>
            )}
            {draftId && source !== undefined && (
              <OrderVisitStep
                key={`${clientId}:${draftId}:${previousVisitId}`}
                client={selectedClient}
                draftId={draftId}
                source={source}
                editing={Boolean(previousVisitId)}
                onEdit={() => {
                  if (source) {
                    navigateOrder({ clientId, draftId, previousVisitId: source.id });
                  }
                }}
                onBackToFindClient={() => navigateOrder({})}
                onSaved={(saved) => {
                  queryClient.setQueryData(["visits", saved.id], saved);
                  navigateOrder({ visitId: saved.id }, true);
                }}
              />
            )}
          </section>
        )}
      {!wrongClient && !error && !draft.isLoading && selectedClient && savedVisit && (
        <OrderItems
          key={`${orderClientId}:${visitId}`}
          client={selectedClient}
          visit={savedVisit}
          location={facilityId || savedDraft?.facilityId || ""}
          formId={formId ?? (!facilityId ? savedDraft?.formId : undefined) ?? ""}
          familySizeOptionId={familySizeOptionId ?? savedDraft?.familySizeOptionId ?? ""}
          savedDraft={savedDraft}
          stage={confirmingSavedVisit ? "confirm" : fulfillmentStage}
          onStage={(nextStage, order) => {
            navigateOrder({
              clientId,
              visitId,
              facilityId: order?.facilityId ?? facilityId,
              formId: order?.formId ?? formId,
              familySizeOptionId: order?.familySizeOptionId ?? familySizeOptionId,
              stage: nextStage ?? "",
            });
          }}
          onSelection={(changes) =>
            navigateOrder(
              { clientId, visitId, facilityId, formId, familySizeOptionId, ...changes },
              true,
            )
          }
        />
      )}
    </div>
  );
}

function OrderItems({
  client,
  visit,
  location,
  formId,
  familySizeOptionId,
  savedDraft,
  stage,
  onStage,
  onSelection,
}: {
  client: Person;
  visit: Visit;
  location: string;
  formId: string;
  familySizeOptionId: string;
  savedDraft: CompleteOrder | undefined;
  stage: SavedVisitStage | undefined;
  onStage: (stage: SavedVisitStage | undefined, order?: CompleteOrder) => void;
  onSelection: (changes: Record<string, string>) => void;
}) {
  const queryClient = useQueryClient();
  const reviewDraft = stage === "gather" ? savedDraft : undefined;
  const completing = stage === "complete";
  const stepHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    stepHeading.current?.focus();
  }, [stage]);
  const [notes, setNotes] = useState(savedDraft?.notes ?? "");
  const [customFields, setCustomFields] = useState<CustomFields>(savedDraft?.customFields ?? {});
  const [productQuantities, setProductQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      savedDraft?.products.map(({ productId, quantity }) => [productId, quantity]) ?? [],
    ),
  );
  const [writeIns, setWriteIns] = useState<WriteInDraft[]>(
    () => savedDraft?.writeIns?.map((item) => ({ ...item, id: crypto.randomUUID() })) ?? [],
  );
  const [categoryNotes, setCategoryNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      savedDraft?.categoryNotes?.map(({ categoryId, note }) => [categoryId, note]) ?? [],
    ),
  );
  const [resourceQuantities, setResourceQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(
      savedDraft?.resources.map(({ serviceId, quantity }) => [serviceId, quantity]) ?? [],
    ),
  );
  const [validationError, setValidationError] = useState<string>();
  const [onlyOrderedProducts, setOnlyOrderedProducts] = useState(true);
  const [completeVisit, setCompleteVisit] = useState(true);
  const locations = useQuery({
    queryKey: ["order-locations-with-forms"],
    queryFn: getOrderLocationsWithForms,
  });
  const homeLocationId = visit.clientSnapshot ? visit.clientSnapshot.facilityId : client.facilityId;
  const selectedLocation = locations.data?.find(({ id }) => id === location);
  const defaultLocation = locations.data?.find(({ id }) => id === homeLocationId);
  const facilityId =
    (location ? (selectedLocation?.id ?? "") : defaultLocation?.id) ||
    (locations.data?.length === 1 ? (locations.data[0]?.id ?? "") : "");
  const setup = useQuery({
    queryKey: ["order-setup", facilityId],
    queryFn: () => getOrderSetup(facilityId),
    enabled: Boolean(facilityId) && !locations.isError && !visit.order,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const checkout = useMutation({
    mutationFn: completeOrder,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["order-setup", facilityId] });
      void queryClient.invalidateQueries({ queryKey: ["products", facilityId] });
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
      void queryClient.invalidateQueries({ queryKey: ["order-history"] });
      void queryClient.invalidateQueries({ queryKey: ["open-order-visit", client.id] });
    },
  });
  const saveDraft = useMutation({
    mutationFn: saveOrderDraft,
    onSuccess: (_receipt, order) => {
      queryClient.setQueryData(["order-drafts", visit.id], { draft: order });
      void queryClient.invalidateQueries({ queryKey: ["order-history"] });
      void queryClient.invalidateQueries({ queryKey: ["open-order-visit", client.id] });
      onStage("gather", order);
    },
  });

  function clearFormSelections() {
    setCustomFields({});
    setProductQuantities({});
    setWriteIns([]);
    setCategoryNotes({});
    setValidationError(undefined);
    checkout.reset();
  }

  function changeLocation(id: string | null) {
    onSelection({ facilityId: id ?? "", formId: "" });
    clearFormSelections();
    setResourceQuantities({});
  }

  function updateWriteIn(next: WriteInDraft) {
    setWriteIns(writeIns.map((item) => (item.id === next.id ? next : item)));
  }

  const catalog = setup.data?.catalog;
  const forms = setup.data?.forms ?? [];
  const activeForm = forms.length === 1 ? forms[0] : forms.find(({ id }) => id === formId);
  const familySizeOptions = catalog?.familySizeOptions ?? [];
  const selectedSize = familySizeOptions.find(({ id }) => id === familySizeOptionId);
  const catalogCategories = new Map(catalog?.categories.map((category) => [category.id, category]));
  const categories =
    activeForm?.categoryIds.flatMap((id) => {
      const category = catalogCategories.get(id);
      if (
        !category ||
        (!category.products.length && !category.allowWriteIns && !category.allowNotes)
      ) {
        return [];
      }
      const limit = selectedSize ? orderCategoryLimit(category, selectedSize.id) : 0;
      const items = writeIns.filter((item) => item.categoryId === id);
      const selected = category.products.reduce(
        (total, product) => total + (productQuantities[product.id] ?? 0),
        items.reduce((total, item) => total + item.quantity, 0),
      );
      return [
        { ...category, items, limit, selected, exceedsLimit: limit !== null && selected > limit },
      ];
    }) ?? [];
  const selectedStockUnits = categories.reduce((total, category) => total + category.selected, 0);
  const requestedProductIds = new Set(savedDraft?.products.map(({ productId }) => productId));
  const visibleCategories =
    completing && onlyOrderedProducts
      ? categories
          .map((category) => ({
            ...category,
            products: category.products.filter(
              ({ id }) => requestedProductIds.has(id) || (productQuantities[id] ?? 0) > 0,
            ),
          }))
          .filter(
            ({ id, products, items }) =>
              products.length || items.length || categoryNotes[id]?.trim(),
          )
      : categories;
  const availableResources = (setup.data?.resources ?? []).filter(
    ({ id }) => id !== activeForm?.serviceId,
  );
  const resources = availableResources.flatMap(({ id }) => {
    const quantity = resourceQuantities[id] ?? 0;
    return quantity > 0 ? [{ serviceId: id, quantity }] : [];
  });
  const clientName = formatName(client);
  const completed = Boolean(checkout.data || visit.order);
  const visitStillOpen = visit.order
    ? visit.status === "in_progress"
    : checkout.data?.visitCompleted === false;
  const resourceNames = new Map(setup.data?.resources.map(({ id, name }) => [id, name]));
  const gatherProducts = new Map(
    (reviewDraft ? catalog?.categories : undefined)?.flatMap(({ id: categoryId, products }) =>
      products.map(({ id, name }) => [id, { name, categoryId }] as const),
    ),
  );
  const gatherGroups = new Map<
    string | undefined,
    { key: string; name: string; quantity: number }[]
  >();
  for (const { categoryId: groupId, ...item } of [
    ...(reviewDraft?.products.map(({ productId, quantity }) => {
      const product = gatherProducts.get(productId);
      return {
        key: productId,
        name: product?.name ?? "Unavailable product",
        quantity,
        categoryId: product?.categoryId,
      };
    }) ?? []),
    ...(reviewDraft?.writeIns?.map(({ name, quantity, categoryId }, index) => ({
      key: `write-in-${index}`,
      name: `${name} (write-in)`,
      quantity,
      categoryId,
    })) ?? []),
  ]) {
    const items = gatherGroups.get(groupId) ?? [];
    items.push(item);
    gatherGroups.set(groupId, items);
  }
  const gatherCategoryIds = new Set([...(activeForm?.categoryIds ?? []), ...gatherGroups.keys()]);
  const gatherResources =
    reviewDraft?.resources.filter(({ serviceId }) => serviceId !== activeForm?.serviceId) ?? [];
  const completionLabel = checkout.isPending ? "Completing…" : "Complete order";
  const saveLabel = saveDraft.isPending ? "Saving…" : "Save and gather order";
  const hasForm = Boolean(setup.data && activeForm);
  if (!completed && visit.status !== "in_progress") {
    return <Notice>This visit is no longer available for a new order.</Notice>;
  }

  return (
    <>
      {completed && (
        <AdminCard class="w-full space-y-4">
          <Notice>
            <strong>Order completed for {clientName}.</strong>
            {visitStillOpen && <span> The visit is still in progress.</span>}
          </Notice>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <ActionLink href={newOrderPath}>Start another order</ActionLink>
            <ActionLink href={`/visits/${encodeURIComponent(visit.id)}`}>View visit</ActionLink>
          </div>
        </AdminCard>
      )}
      {!completed && stage === "confirm" && (
        <AdminCard class="space-y-4">
          <div class="flex flex-wrap items-center gap-3">
            <h2 ref={stepHeading} tabIndex={-1} class="text-xl font-semibold">
              Confirm visit for {clientName}
            </h2>
            <OrderVisitEligibility clientId={visit.clientId} occurredAt={visit.occurredAt} />
          </div>
          <p>Visit started {new Date(visit.occurredAt).toLocaleString()}.</p>
          <p>This visit is already linked to the order.</p>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <ActionLink href={newOrderPath}>Back to find client</ActionLink>
            <div class="flex flex-wrap items-center gap-3">
              <ActionLink href={`/visits/${encodeURIComponent(visit.id)}`}>View visit</ActionLink>
              <Button type="button" onClick={() => onStage(undefined)}>
                Continue to take order
              </Button>
            </div>
          </div>
        </AdminCard>
      )}
      {!completed && reviewDraft && (
        <AdminCard class="@container space-y-4">
          <h2 ref={stepHeading} tabIndex={-1} class="text-xl font-semibold">
            Gather order for {clientName}
          </h2>
          <p>Use this list to gather the requested items.</p>
          <p class="text-sm text-slate-600">
            {locations.data?.find(({ id }) => id === reviewDraft.facilityId)?.name} ·{" "}
            {activeForm?.name} · Family size {selectedSize?.label}
          </p>
          {setup.isPending && <output>Loading the order form…</output>}
          {!setup.isPending && gatherGroups.size > 0 && (
            <div class="gap-x-8 @min-[43rem]:columns-2">
              {[...gatherCategoryIds].map((id) => {
                const items = gatherGroups.get(id);
                if (!items) {
                  return null;
                }
                const label =
                  (id ? catalogCategories.get(id)?.name : undefined) ?? "Uncategorized products";
                return (
                  <div
                    key={id ?? "uncategorized"}
                    class="mb-6 break-inside-avoid only:mb-0 only:[column-span:all]"
                  >
                    <h3 class="font-semibold">{label}</h3>
                    <ul
                      aria-label={label}
                      class="mt-1 divide-y divide-slate-200 border-t border-slate-200"
                    >
                      {items.map(({ key, name, quantity }) => (
                        <li key={key} class="break-words py-2">
                          {quantity} × {name}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
          {!setup.isPending && gatherResources.length > 0 && (
            <div>
              <h3 class="font-semibold">Additional resources</h3>
              <ul
                aria-label="Additional resources"
                class="mt-1 divide-y divide-slate-200 border-t border-slate-200"
              >
                {gatherResources.map(({ serviceId, quantity }) => (
                  <li key={serviceId} class="py-2">
                    {quantity} × {resourceNames.get(serviceId) ?? "Additional resource"}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl class="space-y-2 text-sm">
            {activeForm &&
              summarizeOrderFields(activeForm, reviewDraft.customFields).summary?.map(
                ({ key, label, value }) => (
                  <div key={key}>
                    <dt class="font-semibold">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ),
              )}
            {reviewDraft.categoryNotes?.map(({ categoryId, note }) => (
              <div key={categoryId}>
                <dt class="font-semibold">
                  {catalogCategories.get(categoryId)?.name ?? "Category"} notes
                </dt>
                <dd class="whitespace-pre-wrap">{note}</dd>
              </div>
            ))}
            {reviewDraft.notes && (
              <div>
                <dt class="font-semibold">Order notes</dt>
                <dd class="whitespace-pre-wrap">{reviewDraft.notes}</dd>
              </div>
            )}
          </dl>
          {checkout.error && <ErrorNotice error={checkout.error} />}
          {setup.error && <ErrorNotice error={setup.error} />}
          {validationError && <ErrorNotice error={validationError} />}
          <div class="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={checkout.isPending}
              onClick={() => {
                setValidationError(undefined);
                onStage(undefined);
              }}
            >
              Back to take order
            </Button>
            <Button
              type="button"
              class="ml-auto"
              disabled={checkout.isPending || !setup.data}
              onClick={() => onStage("complete")}
            >
              Continue to complete order
            </Button>
          </div>
        </AdminCard>
      )}
      {!completed && !reviewDraft && stage !== "confirm" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (checkout.isPending || saveDraft.isPending || !activeForm || !selectedSize) {
              return;
            }
            const fields = summarizeOrderFields(activeForm, customFields);
            if (fields.error) {
              setValidationError(fields.error);
              return;
            }
            const parsed = completeOrderSchema.safeParse({
              notes,
              customFields,
              id: visit.id,
              clientId: client.id,
              facilityId,
              formId: activeForm.id,
              familySizeOptionId: selectedSize.id,
              products: categories.flatMap(({ products }) =>
                products.flatMap(({ id }) => {
                  const quantity = productQuantities[id] ?? 0;
                  return quantity > 0 ? [{ productId: id, quantity }] : [];
                }),
              ),
              writeIns: categories.flatMap(({ items }) =>
                items.map(({ categoryId, name, quantity }) => ({ categoryId, name, quantity })),
              ),
              categoryNotes: categories.flatMap(({ id, allowNotes }) => {
                const note = categoryNotes[id]?.trim();
                return allowNotes && note ? [{ categoryId: id, note }] : [];
              }),
              resources,
            });
            if (!parsed.success) {
              setValidationError(parsed.error.issues[0]?.message ?? "Check the order details.");
              return;
            }
            setValidationError(undefined);
            if (completing) {
              checkout.mutate({ ...parsed.data, completeVisit });
            } else {
              checkout.reset();
              saveDraft.mutate(parsed.data);
            }
          }}
        >
          <fieldset class="min-w-0 space-y-5" disabled={saveDraft.isPending || checkout.isPending}>
            {completing ? (
              <h2 ref={stepHeading} tabIndex={-1} class="text-xl font-semibold">
                Complete order for {clientName}
              </h2>
            ) : (
              <AdminCard class="space-y-4" aria-labelledby="order-visit-heading">
                <h2
                  ref={stepHeading}
                  tabIndex={-1}
                  class="text-xl font-semibold"
                  id="order-visit-heading"
                >
                  Order for {clientName}
                </h2>
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <p>
                    Visit started {new Date(visit.occurredAt).toLocaleString()}
                    {client.legacyId && (
                      <span class="ml-2 text-sm text-slate-600">Client ID: {client.legacyId}</span>
                    )}
                  </p>
                  <ActionLink href={`/visits/${encodeURIComponent(visit.id)}`}>
                    View visit
                  </ActionLink>
                </div>
                <div class="grid gap-4 sm:grid-cols-2">
                  <div>
                    {locations.isPending && <output>Loading locations…</output>}
                    {locations.error && <ErrorNotice error={locations.error} />}
                    {locations.data &&
                      (locations.data.length ? (
                        <OrderLocationField
                          locations={locations.data}
                          value={facilityId}
                          onChange={changeLocation}
                        />
                      ) : (
                        <Notice>No locations with order forms are configured.</Notice>
                      ))}
                  </div>
                  {forms.length > 1 && (
                    <OrderField label="Order form">
                      <select
                        required
                        class={orderInputClass}
                        value={activeForm?.id ?? ""}
                        onChange={(event) => {
                          onSelection({ formId: event.currentTarget.value });
                          clearFormSelections();
                        }}
                      >
                        <option value="">Select an order form</option>
                        {forms.map(({ id, name }) => (
                          <option key={id} value={id}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </OrderField>
                  )}
                  <OrderField label="Family size">
                    <select
                      required
                      class={orderInputClass}
                      disabled={!activeForm || !familySizeOptions.length}
                      value={selectedSize?.id ?? ""}
                      onChange={(event) =>
                        onSelection({ familySizeOptionId: event.currentTarget.value })
                      }
                    >
                      <option value="">Select a family size</option>
                      {familySizeOptions.map(({ id, label }) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <span class="block text-sm font-normal text-slate-600">
                      Household size on file:{" "}
                      {(visit.clientSnapshot ?? client).householdMembers.filter(
                        ({ active }) => active,
                      ).length + 1}
                    </span>
                  </OrderField>
                  <ConfiguredCustomFields
                    fields={(activeForm?.customFields ?? []).map((field) => ({
                      ...resolveCustomField(field),
                      isNullable: true,
                    }))}
                    values={customFields}
                    onChange={setCustomFields}
                  />
                </div>
              </AdminCard>
            )}

            {facilityId && setup.isPending && <output>Loading the order form…</output>}
            {setup.error && <ErrorNotice error={setup.error} />}
            {setup.data && !activeForm && (
              <Notice>
                {forms.length
                  ? "Select an order form to continue."
                  : "This location has no order forms and cannot take orders."}
              </Notice>
            )}
            {setup.data && activeForm && (
              <>
                {selectedSize && (
                  <AdminCard class="@container space-y-4" aria-labelledby="order-stock-heading">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <h2 class="text-xl font-semibold" id="order-stock-heading">
                        Products
                      </h2>
                      {completing && (
                        <label class="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={onlyOrderedProducts}
                            onChange={(event) =>
                              setOnlyOrderedProducts(event.currentTarget.checked)
                            }
                          />
                          Only ordered products
                        </label>
                      )}
                    </div>
                    {visibleCategories.length === 0 && (
                      <p class="text-slate-600">
                        {completing && onlyOrderedProducts
                          ? "No ordered products to show."
                          : "This form has no product categories to fill out."}
                      </p>
                    )}
                    <div class="gap-x-8 @min-[43rem]:columns-2">
                      {visibleCategories.map(
                        ({
                          id,
                          name,
                          products,
                          items,
                          selected,
                          limit,
                          exceedsLimit,
                          allowWriteIns,
                          allowNotes,
                        }) => (
                          <details
                            key={id}
                            open
                            aria-labelledby={`order-category-${id}`}
                            class="group/category mb-6 block w-full min-w-0 break-inside-avoid only:mb-0 only:[column-span:all]"
                            onInvalidCapture={(event) => {
                              event.currentTarget.open = true;
                            }}
                          >
                            <summary class="block cursor-pointer rounded-t border-b border-slate-200 py-2 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-brand-primary [&::-webkit-details-marker]:hidden">
                              <span class="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <ChevronDown
                                  aria-hidden="true"
                                  size={16}
                                  class="shrink-0 -rotate-90 text-slate-600 group-open/category:rotate-0"
                                />
                                <span
                                  id={`order-category-${id}`}
                                  class="min-w-0 flex-1 break-words font-semibold"
                                >
                                  {name}
                                </span>
                                <output class="text-sm tabular-nums text-slate-700">
                                  {limit === null
                                    ? `${selected} selected`
                                    : `${selected} of ${limit} selected`}
                                </output>
                                {exceedsLimit && (
                                  <span class="w-full text-sm text-red-800">
                                    Reduce the selections for this family size.
                                  </span>
                                )}
                              </span>
                            </summary>
                            <ul class="divide-y divide-slate-100">
                              {products.map((product) => {
                                const quantity = productQuantities[product.id] ?? 0;
                                const remaining =
                                  limit === null ? null : limit - selected + quantity;
                                const max = productSelectionLimit(product, remaining);
                                return (
                                  <li
                                    key={product.id}
                                    class={`flex items-center justify-between gap-3 px-2 py-1.5 ${quantity > 0 ? "rounded bg-brand-primary/10" : ""}`}
                                  >
                                    <span class="flex min-w-0 flex-wrap items-baseline gap-x-2 break-words">
                                      <span
                                        class={quantity > 0 ? "min-w-0 font-semibold" : "min-w-0"}
                                      >
                                        {product.name}
                                      </span>
                                      {product.status !== "available" && (
                                        <span
                                          class={`text-sm ${product.status === "low_stock" ? "font-medium text-amber-800" : "text-slate-600"}`}
                                        >
                                          {product.status === "on_hand"
                                            ? `${product.quantity} on hand`
                                            : stockStatusLabels[product.status]}
                                        </span>
                                      )}
                                    </span>
                                    <OrderQuantity
                                      label={`${name}: ${product.name} quantity`}
                                      value={quantity}
                                      max={max}
                                      onChange={(next) =>
                                        setProductQuantities({
                                          ...productQuantities,
                                          [product.id]: next,
                                        })
                                      }
                                    />
                                  </li>
                                );
                              })}
                            </ul>
                            {allowWriteIns && (
                              <div class="space-y-2 py-2">
                                {items.map((item, index) => (
                                  <div key={item.id} class="flex flex-wrap items-end gap-2">
                                    <OrderField
                                      label={`Write-in item ${index + 1} for ${name}`}
                                      className="min-w-36 flex-1"
                                    >
                                      <input
                                        required
                                        class={orderInputClass}
                                        maxLength={120}
                                        value={item.name}
                                        onInput={(event) =>
                                          updateWriteIn({
                                            ...item,
                                            name: event.currentTarget.value,
                                          })
                                        }
                                      />
                                    </OrderField>
                                    <div class="flex items-center gap-1">
                                      <OrderQuantity
                                        label={`${name}: write-in item ${index + 1} quantity`}
                                        min={1}
                                        max={
                                          limit === null
                                            ? maxOrderLineQuantity
                                            : Math.max(
                                                1,
                                                Math.min(
                                                  maxOrderLineQuantity,
                                                  limit - selected + item.quantity,
                                                ),
                                              )
                                        }
                                        value={item.quantity}
                                        onChange={(quantity) =>
                                          updateWriteIn({
                                            ...item,
                                            quantity,
                                          })
                                        }
                                      />
                                      <Button
                                        type="button"
                                        variant="quiet"
                                        size="icon"
                                        aria-label={`Remove write-in item ${index + 1} for ${name}`}
                                        onClick={() =>
                                          setWriteIns(
                                            writeIns.filter((entry) => entry.id !== item.id),
                                          )
                                        }
                                      >
                                        <X aria-hidden="true" size={16} />
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={
                                    (limit !== null && selected >= limit) || writeIns.length >= 400
                                  }
                                  onClick={() =>
                                    setWriteIns([
                                      ...writeIns,
                                      {
                                        id: crypto.randomUUID(),
                                        categoryId: id,
                                        name: "",
                                        quantity: 1,
                                      },
                                    ])
                                  }
                                >
                                  Add {name} write-in item
                                </Button>
                              </div>
                            )}
                            {allowNotes && (
                              <OrderField label={`${name} notes`} className="py-2">
                                <textarea
                                  rows={2}
                                  class={`${orderInputClass} py-2`}
                                  maxLength={2000}
                                  value={categoryNotes[id] ?? ""}
                                  onInput={(event) =>
                                    setCategoryNotes({
                                      ...categoryNotes,
                                      [id]: event.currentTarget.value,
                                    })
                                  }
                                />
                              </OrderField>
                            )}
                          </details>
                        ),
                      )}
                    </div>
                  </AdminCard>
                )}
                <AdminCard
                  class="space-y-3"
                  aria-labelledby={completing ? undefined : "order-resources-heading"}
                >
                  {!completing && (
                    <>
                      <h2 class="text-xl font-semibold" id="order-resources-heading">
                        Additional resources
                      </h2>
                      {!availableResources.length && (
                        <p class="text-slate-600">No services are configured for this location.</p>
                      )}
                      <ul class="divide-y divide-slate-100">
                        {availableResources.map(({ id, name }) => (
                          <li key={id} class="flex items-center justify-between gap-3 py-2">
                            <span class="min-w-0 break-words">{name}</span>
                            <OrderQuantity
                              label={`${name} quantity`}
                              max={maxOrderLineQuantity}
                              value={resourceQuantities[id] ?? 0}
                              onChange={(quantity) =>
                                setResourceQuantities({
                                  ...resourceQuantities,
                                  [id]: quantity,
                                })
                              }
                            />
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <OrderField label={completing ? "Order notes" : "Order and social service notes"}>
                    <textarea
                      class={`${orderInputClass} py-2`}
                      rows={3}
                      maxLength={2000}
                      value={notes}
                      onInput={(event) => setNotes(event.currentTarget.value)}
                    />
                  </OrderField>
                </AdminCard>
              </>
            )}
            <div class="space-y-3">
              {validationError && <ErrorNotice error={validationError} />}
              {saveDraft.error && <ErrorNotice error={saveDraft.error} />}
              {checkout.error && <ErrorNotice error={checkout.error} />}
              <div
                class={`flex flex-wrap justify-between gap-3 ${completing ? "items-end" : "items-center"}`}
              >
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    checkout.reset();
                    setValidationError(undefined);
                    onStage(completing ? "gather" : "confirm");
                  }}
                >
                  {completing ? "Back to gather order" : "Back to confirm visit"}
                </Button>
                <div
                  class={
                    completing
                      ? "flex flex-col items-end gap-3"
                      : "flex flex-wrap items-center gap-3"
                  }
                >
                  {!completing && hasForm && (
                    <p class="text-sm tabular-nums text-slate-600">
                      Resources selected: {resources.length}
                    </p>
                  )}
                  {completing && checkout.error && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={async () => {
                        const result = await setup.refetch();
                        if (result.isSuccess) {
                          checkout.reset();
                        }
                      }}
                    >
                      Reload stock
                    </Button>
                  )}
                  {completing && hasForm && (
                    <label class="flex w-fit items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={completeVisit}
                        onChange={(event) => setCompleteVisit(event.currentTarget.checked)}
                      />
                      Complete visit
                    </label>
                  )}
                  {hasForm && (
                    <Button
                      type="submit"
                      disabled={
                        categories.some(({ exceedsLimit }) => exceedsLimit) ||
                        (!selectedStockUnits && !resources.length)
                      }
                    >
                      {completing ? completionLabel : saveLabel}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </fieldset>
        </form>
      )}
    </>
  );
}
