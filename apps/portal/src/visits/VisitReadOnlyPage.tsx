import { useEffect, useState } from "preact/hooks";
import type { Person, Visit } from "@thecaringplace/open-pantry-contracts";
import { formatName } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { PageHeading } from "../components/PageHeading.js";
import { EntityNotesAndFilesPanel } from "../components/EntityNotesAndFilesPanel.js";
import { getPerson } from "../people/api.js";
import { getVisit } from "./api.js";

export default function VisitReadOnlyPage({ visitId }: { visitId: string }) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [client, setClient] = useState<Person | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"details" | "notes-files">("details");

  useEffect(() => {
    let active = true;
    void getVisit(visitId)
      .then(async (record) => {
        const person = await getPerson(record.clientId).catch(() => null);
        if (active) {
          setVisit(record);
          setClient(person);
        }
        return record;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load visit.");
        }
      });
    return () => {
      active = false;
    };
  }, [visitId]);

  if (error || !visit) {
    return (
      <>
        <PageHeading title="Visit details" />
        {error ? (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        ) : (
          <output>Loading visit…</output>
        )}
      </>
    );
  }

  return (
    <>
      <PageHeading title={`Visit · ${new Date(visit.occurredAt).toLocaleString()}`} />
      <div
        aria-label="Visit sections"
        class="flex flex-wrap border-b border-slate-200"
        role="tablist"
      >
        <Button
          aria-controls="visit-readonly-details-panel"
          aria-selected={activeTab === "details"}
          id="visit-readonly-details-tab"
          onClick={() => setActiveTab("details")}
          role="tab"
          type="button"
          variant="tab"
        >
          Details
        </Button>
        <Button
          aria-controls="visit-readonly-notes-files-panel"
          aria-selected={activeTab === "notes-files"}
          id="visit-readonly-notes-files-tab"
          onClick={() => setActiveTab("notes-files")}
          role="tab"
          type="button"
          variant="tab"
        >
          Notes &amp; files
        </Button>
      </div>
      <div
        aria-labelledby="visit-readonly-details-tab"
        hidden={activeTab !== "details"}
        id="visit-readonly-details-panel"
        role="tabpanel"
      >
        <AdminCard class="max-w-7xl space-y-4">
          <h2 class="text-lg font-semibold">Visit details</h2>
          <p>
            <span class="font-medium">Client: </span>
            {client ? formatName(client) : visit.clientId}
          </p>
          <p>
            <span class="font-medium">Status: </span>
            {formatStatus(visit.status)}
          </p>
          {visit.legacyId && (
            <p>
              <span class="font-medium">Legacy ID: </span>
              {visit.legacyId}
            </p>
          )}
          <section class="space-y-2">
            <h3 class="font-medium">Services</h3>
            {visit.administrations.length === 0 ? (
              <p class="text-sm text-slate-600">No services recorded.</p>
            ) : (
              <ul class="list-inside list-disc space-y-1">
                {visit.administrations.map((item, index) => (
                  <li key={`${item.serviceId}-${index}`}>
                    {item.serviceName}
                    {item.quantity > 1 ? ` × ${item.quantity}` : ""}
                    {item.comments && (
                      <p class="ml-5 whitespace-pre-wrap text-sm">{item.comments}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </AdminCard>
      </div>
      <div
        aria-labelledby="visit-readonly-notes-files-tab"
        hidden={activeTab !== "notes-files"}
        id="visit-readonly-notes-files-panel"
        role="tabpanel"
      >
        {activeTab === "notes-files" && (
          <EntityNotesAndFilesPanel entityId={visitId} entityType="visit" />
        )}
      </div>
    </>
  );
}

function formatStatus(status: Visit["status"]) {
  return { in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" }[status];
}
