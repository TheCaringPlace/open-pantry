export type PersonTab =
  | "profile"
  | "visits"
  | "visit-history"
  | "notes-files"
  | "time-entries"
  | "badges"
  | "donations";

export function personTabPath(personId: string, tab: PersonTab = "profile") {
  const personPath = `/portal/people/${encodeURIComponent(personId)}`;
  return tab === "profile" ? personPath : `${personPath}/${tab}`;
}
