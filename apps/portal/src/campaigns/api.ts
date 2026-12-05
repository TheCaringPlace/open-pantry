import type { Campaign, PaginationQuery } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type CampaignCreateInput = NonNullable<
  paths["/api/campaigns"]["post"]["requestBody"]
>["content"]["application/json"];
export type CampaignUpdateInput = NonNullable<
  paths["/api/campaigns/{campaignId}"]["patch"]["requestBody"]
>["content"]["application/json"];

export function listCampaignsPage(query: PaginationQuery): Promise<PagedResult<Campaign>> {
  return pantryApiClient
    .GET("/api/campaigns", { params: { query: paginationApiParams(query) } })
    .then(unwrapApiResponse);
}

export function getCampaign(id: string): Promise<Campaign> {
  return pantryApiClient
    .GET("/api/campaigns/{campaignId}", { params: { path: { campaignId: id } } })
    .then(unwrapApiResponse);
}

export function createCampaign(input: CampaignCreateInput): Promise<Campaign> {
  return pantryApiClient.POST("/api/campaigns", { body: input }).then(unwrapApiResponse);
}

export function updateCampaign(id: string, input: CampaignUpdateInput): Promise<Campaign> {
  return pantryApiClient
    .PATCH("/api/campaigns/{campaignId}", {
      params: { path: { campaignId: id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteCampaign(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/campaigns/{campaignId}", { params: { path: { campaignId: id } } })
    .then(unwrapApiResponse);
}
