import { useMutation, useQueryClient } from "@tanstack/preact-query";
import { Button, Notice, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import type { Person, Visit } from "@thecaringplace/open-pantry-contracts";
import { ClientVisitsEditor, orderVisitDraft } from "../clients/ClientVisitsEditor.js";
import { AdminCard } from "../components/AdminCard.js";
import { useFormFields } from "../fields/useFormFields.js";
import { createVisit } from "../visits/api.js";

export function OrderVisitStep({
  client,
  draftId,
  source,
  editing,
  onEdit,
  onSaved,
}: {
  client: Person;
  draftId: string;
  source: Visit | null;
  editing: boolean;
  onEdit: () => void;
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
      return <output>Loading visit fields…</output>;
    }
    if (fields.error) {
      return <ErrorNotice error={fields.error} />;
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
          orderDraft={{ id: draftId, source, onSaved }}
        />
      </div>
    );
  }
  return (
    <AdminCard class="space-y-4">
      <h3 class="font-semibold">Has anything changed since the last visit?</h3>
      <p class="text-sm text-slate-600">
        Previous visit: {new Date(source.occurredAt).toLocaleDateString()}. Confirm the client’s
        details before taking the order.
      </p>
      {save.error && <ErrorNotice error={save.error} />}
      {save.isPending && <Notice>Creating visit…</Notice>}
      <div class="flex flex-wrap gap-3">
        <Button type="button" disabled={save.isPending} onClick={() => save.mutate()}>
          No changes — create visit
        </Button>
        <Button type="button" variant="secondary" disabled={save.isPending} onClick={onEdit}>
          Update copied details
        </Button>
      </div>
    </AdminCard>
  );
}
