import { useMutation, useQueryClient } from "@tanstack/preact-query";
import type { Person, Visit } from "@thecaringplace/open-pantry-contracts";
import { ActionLink, Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { ClientVisitsEditor, orderVisitDraft } from "../clients/ClientVisitsEditor.js";
import { AdminCard } from "../components/AdminCard.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createVisit } from "../visits/api.js";
import { PreviousVisitSummary } from "./PreviousVisitSummary.js";

export function OrderVisitStep({
  client,
  draftId,
  source,
  editing,
  onEdit,
  onBackToFindClient,
  onSaved,
}: {
  client: Person;
  draftId: string;
  source: Visit | null;
  editing: boolean;
  onEdit: () => void;
  onBackToFindClient: () => void;
  onSaved: (visit: Visit) => void;
}) {
  const queryClient = useQueryClient();
  const fields = useFormFields("person");
  const save = useMutation({
    mutationFn: () => {
      const { occurredAt, clientSnapshot, customFields } = orderVisitDraft(client, source);
      return createVisit(
        {
          clientId: client.id,
          occurredAt,
          clientSnapshot: clientSnapshot && {
            ...clientSnapshot,
            incomeBand: clientSnapshot.incomeBand ?? null,
          },
          customFields,
          status: "in_progress",
          legacyId: "",
          administrations: [],
          performedByVolunteerId: null,
        },
        { id: draftId, snapshotOnly: "true" },
      );
    },
    onSuccess: (visit) => {
      void queryClient.invalidateQueries({ queryKey: ["visits"] });
      onSaved(visit);
    },
  });
  if (!source || editing) {
    if (fields.loading) {
      return (
        <div class="space-y-4">
          <output>Loading visit fields…</output>
          <div class="flex justify-start">
            <Button type="button" variant="secondary" onClick={onBackToFindClient}>
              Back to find client
            </Button>
          </div>
        </div>
      );
    }
    if (fields.error) {
      return (
        <div class="space-y-4">
          <ErrorNotice error={fields.error} />
          <div class="flex justify-start">
            <Button type="button" variant="secondary" onClick={onBackToFindClient}>
              Back to find client
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div class="space-y-4">
        <p class="text-slate-600">
          {source
            ? "Review and update the details copied from the previous visit."
            : "There’s no previous visit. Review the client’s details to create their first visit."}
        </p>
        <ClientVisitsEditor
          key={draftId}
          client={client}
          visitId="new"
          personFields={fields.fields}
          onPersonUpdated={() => queryClient.invalidateQueries({ queryKey: ["people"] })}
          orderDraft={{
            id: draftId,
            source,
            onSaved,
            onBack: onBackToFindClient,
          }}
        />
      </div>
    );
  }
  return (
    <AdminCard class="space-y-4">
      <h3 class="font-semibold">Has anything changed since the last visit?</h3>
      <p class="text-sm text-slate-600">
        Confirm the client’s details before taking the order. The summary below shows what was
        recorded at the previous visit.
      </p>
      <PreviousVisitSummary visit={source} />
      {save.error && <ErrorNotice error={save.error} />}
      {save.isPending && <Notice>Creating visit…</Notice>}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <ActionLink href="/portal/orders/new">Back to find client</ActionLink>
        <div class="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onEdit}>
            Update copied details
          </Button>
          <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
            No changes — create visit
          </Button>
        </div>
      </div>
    </AdminCard>
  );
}
