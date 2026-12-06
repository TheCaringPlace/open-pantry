import type {
  Donation,
  DonationCreateInput,
  DonationListItem,
  DonationUpdateInput,
  PaginationQuery,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";

export function listDonationsPage(
  query: PaginationQuery,
  campaignId?: string,
  personId?: string,
): Promise<PagedResult<DonationListItem>> {
  return pantryApiClient
    .GET("/api/donations", {
      params: {
        query: {
          ...paginationApiParams(query),
          ...(campaignId ? { campaignId } : {}),
          ...(personId ? { personId } : {}),
        },
      },
    })
    .then(unwrapApiResponse);
}

export function getDonation(id: string): Promise<Donation> {
  return pantryApiClient
    .GET("/api/donations/{donationId}", { params: { path: { donationId: id } } })
    .then(unwrapApiResponse);
}

export function createDonation(input: DonationCreateInput): Promise<Donation> {
  return pantryApiClient.POST("/api/donations", { body: input }).then(unwrapApiResponse);
}

export function updateDonation(id: string, input: DonationUpdateInput): Promise<Donation> {
  return pantryApiClient
    .PATCH("/api/donations/{donationId}", {
      params: { path: { donationId: id } },
      body: input,
    })
    .then(unwrapApiResponse);
}

export function deleteDonation(id: string): Promise<void> {
  return pantryApiClient
    .DELETE("/api/donations/{donationId}", { params: { path: { donationId: id } } })
    .then(unwrapApiResponse);
}
