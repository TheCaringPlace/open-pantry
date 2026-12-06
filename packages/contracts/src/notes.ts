import { z } from "zod";
import { persistedObjectFields, text, type ExactOptionalProperties } from "./common.js";

export const noteEntityTypeSchema = z.enum(["person", "visit", "campaign", "donation"]);

export const noteSchema = z.object({
  ...persistedObjectFields,
  note: z.string().trim().min(1).max(10_000),
  entityType: noteEntityTypeSchema,
  entityId: text(),
  canModify: z.boolean(),
});

export const noteInputSchema = z.object({ note: z.string().trim().min(1).max(10_000) }).strict();

export type Note = z.infer<typeof noteSchema>;
export type NoteEntityType = z.infer<typeof noteEntityTypeSchema>;
export type NoteInput = ExactOptionalProperties<z.input<typeof noteInputSchema>>;
