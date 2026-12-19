export type PersonTab =
  | "profile"
  | "visits"
  | "visit-history"
  | "notes-files"
  | "time-entries"
  | "badges"
  | "donations";

export function personTabPath(personId: string, tab: PersonTab = "profile") {
  const personPath = `/people/${encodeURIComponent(personId)}`;
  if (tab === "profile") {
    return personPath;
  }
  const tabPath = {
    "visit-history": "visits/history",
    "notes-files": "notes-and-files",
    visits: "visits",
    "time-entries": "time-entries",
    badges: "badges",
    donations: "donations",
  }[tab];
  return `${personPath}/${tabPath}`;
}
