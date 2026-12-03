import type { PersonalAccessToken } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type PersonalAccessTokenCreateInput = NonNullable<
  paths["/api/personal-access-tokens"]["post"]["requestBody"]
>["content"]["application/json"];

export async function listPersonalAccessTokens(): Promise<PersonalAccessToken[]> {
  const result = await pantryApiClient.GET("/api/personal-access-tokens").then(unwrapApiResponse);
  return result.tokens;
}

export function createPersonalAccessToken(input: PersonalAccessTokenCreateInput) {
  return pantryApiClient
    .POST("/api/personal-access-tokens", { body: input })
    .then(unwrapApiResponse);
}

export function revokePersonalAccessToken(id: string): Promise<{ deleted: true }> {
  return pantryApiClient
    .DELETE("/api/personal-access-tokens/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
