import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";
import { useMutation } from "@tanstack/preact-query";
import type { PersonRole } from "@thecaringplace/open-pantry-contracts";
import { getQueryError } from "@thecaringplace/open-pantry-query";
import { Button, ErrorNotice } from "@thecaringplace/open-pantry-ui";
import { HandCoins, Search, UserRound, UserStar } from "lucide-preact";
import { AdminCard } from "../components/AdminCard.js";
import { searchPeople } from "./api.js";

type SearchResults = Awaited<ReturnType<typeof searchPeople>>;
type SearchPerson = SearchResults["people"][number];

export function PeopleSearch({
  title,
  description,
  placeholder,
  type,
  resultDetails,
  renderResultAction,
}: {
  title: string;
  description: string;
  placeholder: string;
  type?: PersonRole;
  resultDetails?: (person: SearchPerson) => ComponentChildren;
  renderResultAction: (person: SearchPerson) => ComponentChildren;
}) {
  const headingId = useId();
  const subject = type === "client" ? "clients" : "people";
  const fieldLabel = type === "client" ? "Client" : "Person";
  const [query, setQuery] = useState("");
  const [resultQuery, setResultQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [validationError, setValidationError] = useState<string>();
  const lookup = useMutation({
    mutationFn: ({ term, cursor }: { term: string; cursor?: string }) =>
      searchPeople(term, type, cursor),
    onSuccess: (next, { cursor }) => {
      setResults((previous) => ({
        ...next,
        people: cursor && previous ? [...previous.people, ...next.people] : next.people,
      }));
    },
  });
  const error =
    validationError ?? getQueryError(lookup.error, lookup.isError, `Unable to search ${subject}.`);
  const nextCursor = results?.cursor;

  return (
    <section aria-labelledby={headingId} class="space-y-4">
      <div>
        <h2 class="text-xl font-semibold text-slate-900" id={headingId}>
          {title}
        </h2>
        <p class="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      <AdminCard>
        <form
          class="flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (lookup.isPending) {
              return;
            }
            const term = query.trim();
            lookup.reset();
            setResults(null);
            setResultQuery(term);
            setValidationError(term ? undefined : `Enter a search term to find ${subject}.`);
            if (term) {
              lookup.mutate({ term });
            }
          }}
        >
          <label class="block flex-1 space-y-1 text-sm font-medium text-slate-700">
            <span>{fieldLabel}</span>
            <input
              autoComplete="off"
              class="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3"
              onInput={(event) => setQuery(event.currentTarget.value)}
              placeholder={placeholder}
              type="search"
              value={query}
            />
          </label>
          <Button variant="primary" disabled={lookup.isPending} type="submit">
            <Search aria-hidden="true" class="mr-2" size={16} />
            {lookup.isPending && !results ? "Searching…" : "Search"}
          </Button>
        </form>
        {error && (
          <div class="mt-4">
            <ErrorNotice error={error} />
          </div>
        )}
        {lookup.isPending && (
          <output aria-live="polite" class="mt-4 block text-sm text-slate-600">
            Searching {subject}…
          </output>
        )}
        {results && (
          <div aria-live="polite" class="mt-5 space-y-3">
            <h3 class="font-semibold text-slate-900">Results for “{resultQuery}”</h3>
            {results.people.length === 0 ? (
              <p class="text-sm text-slate-600">No matching {subject} found.</p>
            ) : (
              <ul
                aria-label={`Matching ${subject}`}
                class="divide-y divide-slate-200 rounded-lg border border-slate-200"
              >
                {results.people.map((person) => (
                  <li
                    class="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 first:rounded-t-lg last:rounded-b-lg"
                    key={person.id}
                  >
                    <div class="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        class="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700"
                      >
                        {(person.roles.includes("client") || !person.roles.length) && (
                          <UserRound size={18} />
                        )}
                        {person.roles.includes("volunteer") && <UserStar size={18} />}
                        {person.roles.includes("donor") && <HandCoins size={18} />}
                      </span>
                      <div class="min-w-0">
                        <p class="truncate font-semibold text-slate-900">{person.name}</p>
                        <p class="text-xs text-slate-600">
                          {resultDetails?.(person) ?? (person.roles.join(" · ") || "Person")}
                        </p>
                      </div>
                    </div>
                    {renderResultAction(person)}
                  </li>
                ))}
              </ul>
            )}
            {nextCursor && (
              <Button
                disabled={lookup.isPending}
                onClick={() => lookup.mutate({ term: resultQuery, cursor: nextCursor })}
                type="button"
                variant="secondary"
              >
                Show more
              </Button>
            )}
            {!nextCursor && results.hasMore && (
              <p class="text-sm text-slate-600">
                Showing the first {results.people.length} matches for “{resultQuery}”.
              </p>
            )}
          </div>
        )}
      </AdminCard>
    </section>
  );
}
