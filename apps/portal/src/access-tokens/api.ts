import {
  personalAccessTokenCreateSchema,
  personalAccessTokenCreatedSchema,
  personalAccessTokenDeleteSchema,
  personalAccessTokenListSchema,
  type PersonalAccessTokenCreateInput,
  type PersonalAccessToken,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

export type { PersonalAccessToken };

export async function listPersonalAccessTokens(): Promise<PersonalAccessToken[]> {
  const result = await requestJson("/api/personal-access-tokens", {
    parser: (data) => personalAccessTokenListSchema.parse(data),
  });
  return result.tokens;
}

export function createPersonalAccessToken(input: PersonalAccessTokenCreateInput) {
  const body = personalAccessTokenCreateSchema.parse(input);
  return requestJson("/api/personal-access-tokens", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => personalAccessTokenCreatedSchema.parse(data),
  });
}

export function revokePersonalAccessToken(id: string): Promise<{ deleted: true }> {
  return requestJson(`/api/personal-access-tokens/${encodeURIComponent(id)}`, {
    method: "DELETE",
    parser: (data) => personalAccessTokenDeleteSchema.parse(data),
  });
}
