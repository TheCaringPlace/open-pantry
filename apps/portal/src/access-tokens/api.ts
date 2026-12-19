import type {
  PersonalAccessToken,
  PersonalAccessTokenCreateInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export async function listPersonalAccessTokens(): Promise<PersonalAccessToken[]> {
  const result = await pantryApiClient.GET("/api/me/access-tokens").then(unwrapApiResponse);
  return result.tokens;
}

export function createPersonalAccessToken(input: PersonalAccessTokenCreateInput) {
  return pantryApiClient.POST("/api/me/access-tokens", { body: input }).then(unwrapApiResponse);
}

export function revokePersonalAccessToken(id: string): Promise<{ deleted: true }> {
  return pantryApiClient
    .DELETE("/api/me/access-tokens/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}
