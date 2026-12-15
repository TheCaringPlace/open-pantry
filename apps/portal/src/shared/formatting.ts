import { toLocalDateTimeInput } from "@thecaringplace/open-pantry-ui";
import type { Visit } from "@thecaringplace/open-pantry-contracts";

export function formatDate(value: string, options?: Intl.DateTimeFormatOptions): string {
  return new Date(value).toLocaleDateString(undefined, options);
}

export function formatLocalDate(value: string): string {
  return formatDate(`${value}T00:00:00`);
}

export function formatUtcDate(value: string): string {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}

export function toLocalDateInput(date: Date): string {
  return toLocalDateTimeInput(date.toISOString()).slice(0, 10);
}

export function formatTimestamp(value: string): string {
  return new Date(value).toLocaleString();
}

export function formatActor(value: string | null, names: Record<string, string>): string {
  return value ? (names[value] ?? "Unknown user") : "System / legacy";
}

export function formatLoggedTime(hours: number): string {
  const totalMinutes = Math.round(hours * 60);
  const wholeHours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  if (wholeHours === 0) {
    return `${remainingMinutes} min`;
  }
  return remainingMinutes === 0 ? `${wholeHours} hr` : `${wholeHours} hr ${remainingMinutes} min`;
}

export function formatVisitStatus(status: Visit["status"]): string {
  return { in_progress: "In progress", completed: "Completed", cancelled: "Cancelled" }[status];
}
