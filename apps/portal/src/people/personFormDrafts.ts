import type { PersonCreate } from "@thecaringplace/open-pantry-contracts";

const drafts = new Map<string, Partial<PersonCreate>>();

export function getPersonFormDraft(personId: string): Partial<PersonCreate> | null {
  return drafts.get(personId) ?? null;
}

export function savePersonFormDraft(personId: string, values: Partial<PersonCreate>) {
  drafts.set(personId, { ...drafts.get(personId), ...values });
}

export function clearPersonFormDraft(personId: string) {
  drafts.delete(personId);
}
