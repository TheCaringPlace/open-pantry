import {
  volunteerListQuerySchema,
  type PaginationQuery,
  type Volunteer,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type VolunteerCreateInput = NonNullable<
  paths["/api/volunteers"]["post"]["requestBody"]
>["content"]["application/json"];
export type VolunteerUpdateInput = NonNullable<
  paths["/api/volunteers/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type VolunteerSelfUpdateInput = NonNullable<
  paths["/api/me/volunteer"]["patch"]["requestBody"]
>["content"]["application/json"];
export async function listVolunteersPage(query: PaginationQuery): Promise<PagedResult<Volunteer>> {
  const parsed = volunteerListQuerySchema.parse(query);
  return pantryApiClient
    .GET("/api/volunteers", { params: { query: paginationApiParams(parsed) } })
    .then(unwrapApiResponse);
}

export async function getVolunteer(id: string): Promise<Volunteer> {
  const result = await pantryApiClient
    .GET("/api/volunteers/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
  return result.volunteer;
}

export async function createVolunteer(input: VolunteerCreateInput): Promise<Volunteer> {
  const result = await pantryApiClient
    .POST("/api/volunteers", { body: input })
    .then(unwrapApiResponse);
  return result.volunteer;
}

export async function updateVolunteer(id: string, input: VolunteerUpdateInput): Promise<Volunteer> {
  const result = await pantryApiClient
    .PATCH("/api/volunteers/{id}", {
      params: { path: { id } },
      body: input,
    })
    .then(unwrapApiResponse);
  return result.volunteer;
}

export async function getMyVolunteer(): Promise<Volunteer | null> {
  const result = await pantryApiClient.GET("/api/me/volunteer").then(unwrapApiResponse);
  return result.volunteer;
}

export async function updateMyVolunteer(input: VolunteerSelfUpdateInput): Promise<Volunteer> {
  const result = await pantryApiClient
    .PATCH("/api/me/volunteer", { body: input })
    .then(unwrapApiResponse);
  if (!result.volunteer) {
    throw new Error("Your account is not associated with a volunteer record.");
  }
  return result.volunteer;
}

export async function getUserVolunteer(userId: string): Promise<Volunteer | null> {
  const result = await pantryApiClient
    .GET("/api/users/{id}/volunteer", { params: { path: { id: userId } } })
    .then(unwrapApiResponse);
  return result.volunteer;
}

export async function associateUserVolunteer(
  userId: string,
  volunteerId: string | null,
): Promise<Volunteer | null> {
  const result = await pantryApiClient
    .PUT("/api/users/{id}/volunteer", {
      params: { path: { id: userId } },
      body: { volunteerId },
    })
    .then(unwrapApiResponse);
  return result.volunteer;
}

export async function listVolunteerNames(): Promise<Array<{ id: string; name: string }>> {
  const result = await pantryApiClient.GET("/api/volunteers/names").then(unwrapApiResponse);
  return result.volunteers;
}
