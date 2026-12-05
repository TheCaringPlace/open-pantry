import { z } from "zod";
import { text } from "./common.js";

export const RECENT_ITEM_LIMIT = 10;

export const recentItemTypeSchema = z.enum([
  "page",
  "person",
  "visit",
  "facility",
  "service",
  "serviceCategory",
  "user",
  "timeEntry",
  "myTimeEntry",
  "report",
  "campaign",
  "donation",
]);

export const recentItemReferenceSchema = z
  .object({ type: recentItemTypeSchema, id: text().optional(), link: text() })
  .strict();

export const recentItemSchema = recentItemReferenceSchema.extend({ label: text() });

export const recentItemsResponseSchema = z
  .object({ items: z.array(recentItemSchema).max(RECENT_ITEM_LIMIT) })
  .strict();

export const recordRecentItemRequestSchema = z.object({ item: recentItemReferenceSchema }).strict();

export type RecentItemType = z.infer<typeof recentItemTypeSchema>;
export type RecentItemReference = z.infer<typeof recentItemReferenceSchema>;
export type RecentItem = z.infer<typeof recentItemSchema>;
