import { z } from "zod";

const brandColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const validLogoUrlSchema = z.url().trim().max(2048);
const logoUrlSchema = z
  .string()
  .refine((value) => value === "" || validLogoUrlSchema.safeParse(value).success)
  .trim()
  .max(2048);

export const brandingSchema = z.object({
  pantryName: z.string().trim().min(1).max(80),
  primaryColor: brandColorSchema,
  secondaryColor: brandColorSchema,
  logoUrl: logoUrlSchema,
});

export const defaultBranding = brandingSchema.parse({
  pantryName: "The Caring Place",
  primaryColor: "#b83d00",
  secondaryColor: "#233658",
  logoUrl: "https://thecaringplace.info/_astro/logo.DiMMX4RQ_Z1qH5fe.webp",
});

export type Branding = z.infer<typeof brandingSchema>;
