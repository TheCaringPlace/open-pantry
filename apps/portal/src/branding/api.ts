import {
  brandingSchema,
  problemDetailsSchema,
  type Branding,
} from "@thecaringplace/open-pantry-contracts";

export async function saveBranding(branding: Branding): Promise<Branding> {
  const response = await fetch("/api/branding", {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(branding),
  });
  const result: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const problem = problemDetailsSchema.safeParse(result);
    throw new Error(
      problem.success ? (problem.data.detail ?? problem.data.title) : "Could not save branding.",
    );
  }
  const parsed = brandingSchema.safeParse(result);
  if (!parsed.success) {
    throw new Error("The saved branding response was invalid.");
  }
  return parsed.data;
}
