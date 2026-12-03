import { useCallback } from "preact/hooks";
import { Plus } from "lucide-preact";
import { Notice, PrimaryActionLink } from "@thecaringplace/open-pantry-ui";
import type { Volunteer } from "@thecaringplace/open-pantry-contracts";
import { PaginationControls } from "../components/PaginationControls.js";
import { PageHeading } from "../components/PageHeading.js";
import { SearchField } from "../components/SearchField.js";
import { Table } from "../components/Table.js";
import { usePagedData } from "../components/usePagedData.js";
import { listVolunteersPage } from "./api.js";

export default function VolunteersPage() {
  const loadPage = useCallback(
    (query: Parameters<typeof listVolunteersPage>[0]) => listVolunteersPage(query),
    [],
  );
  const { items, hasPrevious, hasNext, previous, next, search, setSearch, page, loading, error } =
    usePagedData<Volunteer>(loadPage);
  return (
    <>
      <PageHeading
        title="Volunteers"
        action={
          <PrimaryActionLink href="/portal/volunteers/new">
            <Plus aria-hidden="true" class="mr-2" size={18} />
            Volunteer
          </PrimaryActionLink>
        }
      />
      <section aria-label="Volunteers list" class="space-y-5">
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <SearchField label="volunteers" onSearchChange={setSearch} search={search} />
        <Table>
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th class="px-4 py-3 font-semibold">Volunteer</th>
              <th class="px-4 py-3 font-semibold">Status</th>
              <th class="px-4 py-3 font-semibold">Contact</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            {loading && items.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  Loading volunteers…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td class="px-4 py-8 text-slate-500" colSpan={3}>
                  No volunteers have been added yet.
                </td>
              </tr>
            ) : (
              items.map((volunteer) => (
                <tr class="hover:bg-slate-50" key={volunteer.id}>
                  <td class="px-4 py-4 font-semibold">
                    <a
                      class="text-brand-primary underline-offset-2 hover:underline"
                      href={`/portal/volunteers/${encodeURIComponent(volunteer.id)}`}
                    >
                      {volunteerName(volunteer)}
                    </a>
                  </td>
                  <td class="px-4 py-4">{volunteer.status}</td>
                  <td class="px-4 py-4">{volunteer.email || volunteer.phone || "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
        <PaginationControls
          loading={loading}
          hasPrevious={hasPrevious}
          hasNext={hasNext}
          onPrevious={previous}
          onNext={next}
          page={page}
        />
      </section>
    </>
  );
}

export function volunteerName(
  volunteer: Pick<Volunteer, "firstName" | "middleName" | "lastName" | "id">,
) {
  return (
    [volunteer.firstName, volunteer.middleName, volunteer.lastName].filter(Boolean).join(" ") ||
    volunteer.id
  );
}
