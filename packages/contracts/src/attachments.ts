import { z } from "zod";
import { persistedObjectFields, text } from "./common.js";

export const attachmentEntityTypeSchema = z.enum(["person", "visit"]);

export const attachmentSchema = z.object({
  ...persistedObjectFields,
  originalName: text().max(255),
  contentType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  description: z.string().max(2000),
  tags: z.array(text().max(40)),
  entityType: attachmentEntityTypeSchema,
  entityId: text(),
  canModify: z.boolean(),
});

export const attachmentUpdateSchema = z
  .object({
    description: z.string().trim().max(2000).default(""),
    tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  })
  .strict();

export type Attachment = z.infer<typeof attachmentSchema>;
export type AttachmentEntityType = z.infer<typeof attachmentEntityTypeSchema>;
