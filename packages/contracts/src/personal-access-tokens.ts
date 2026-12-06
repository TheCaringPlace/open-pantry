import { z } from "zod";
import type { ExactOptionalProperties } from "./common.js";

export const personalAccessTokenSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable(),
  })
  .strict();

export const personalAccessTokenListSchema = z
  .object({ tokens: z.array(personalAccessTokenSchema) })
  .strict();

export const personalAccessTokenCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]),
  })
  .strict();

export const personalAccessTokenCreatedSchema = personalAccessTokenSchema
  .extend({ token: z.string().startsWith("pat_") })
  .strict();

export const personalAccessTokenDeleteSchema = z.object({ deleted: z.literal(true) }).strict();

export type PersonalAccessToken = z.infer<typeof personalAccessTokenSchema>;
export type PersonalAccessTokenCreateInput = ExactOptionalProperties<
  z.input<typeof personalAccessTokenCreateSchema>
>;
export type PersonalAccessTokenCreated = z.infer<typeof personalAccessTokenCreatedSchema>;
