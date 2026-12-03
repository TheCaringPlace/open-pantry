import { randomUUID } from "node:crypto";
import { z } from "zod";

const requestIdSchema = z.string().uuid();

export function resolveRequestId(header: unknown): string {
  const result = requestIdSchema.safeParse(header);
  return result.success ? result.data : randomUUID();
}
