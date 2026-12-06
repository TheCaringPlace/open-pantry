import { randomUUID } from "node:crypto";

export function createAuditedRecord<T extends object>(record: T, actorId: string) {
  const now = new Date().toISOString();
  return {
    ...record,
    id: randomUUID(),
    createdBy: actorId,
    createdAt: now,
    updatedBy: actorId,
    updatedAt: now,
  };
}
