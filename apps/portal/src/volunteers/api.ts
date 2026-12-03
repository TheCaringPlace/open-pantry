import {
  volunteerAssociationResponseSchema,
  volunteerAssociationSchema,
  volunteerCreateSchema,
  volunteerDetailResponseSchema,
  volunteerListQuerySchema,
  volunteerListResponseSchema,
  volunteerNamesResponseSchema,
  volunteerSelfUpdateSchema,
  volunteerUpdateSchema,
  type PaginationQuery,
  type Volunteer,
  type VolunteerCreateInput,
  type VolunteerUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

export type {
  Volunteer,
  VolunteerCreateInput,
  VolunteerUpdateInput,
} from "@thecaringplace/open-pantry-contracts";

export async function listVolunteersPage(query: PaginationQuery): Promise<PagedResult<Volunteer>> {
  const parsed = volunteerListQuerySchema.parse(query);
  return requestJson(`/api/volunteers?${paginationSearchParams(parsed)}`, {
    parser: (data) => volunteerListResponseSchema.parse(data),
  });
}

export async function getVolunteer(id: string): Promise<Volunteer> {
  const result = await requestJson(`/api/volunteers/${encodeURIComponent(id)}`, {
    parser: (data) => volunteerDetailResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function createVolunteer(input: VolunteerCreateInput): Promise<Volunteer> {
  const body = volunteerCreateSchema.parse(input);
  const result = await requestJson("/api/volunteers", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => volunteerDetailResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function updateVolunteer(id: string, input: VolunteerUpdateInput): Promise<Volunteer> {
  const body = volunteerUpdateSchema.parse(input);
  const result = await requestJson(`/api/volunteers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => volunteerDetailResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function getMyVolunteer(): Promise<Volunteer | null> {
  const result = await requestJson("/api/me/volunteer", {
    parser: (data) => volunteerAssociationResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function updateMyVolunteer(input: VolunteerUpdateInput): Promise<Volunteer> {
  const body = volunteerSelfUpdateSchema.parse(input);
  const result = await requestJson("/api/me/volunteer", {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => volunteerAssociationResponseSchema.parse(data),
  });
  if (!result.volunteer) {
    throw new Error("Your account is not associated with a volunteer record.");
  }
  return result.volunteer;
}

export async function getUserVolunteer(userId: string): Promise<Volunteer | null> {
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}/volunteer`, {
    parser: (data) => volunteerAssociationResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function associateUserVolunteer(
  userId: string,
  volunteerId: string | null,
): Promise<Volunteer | null> {
  const body = volunteerAssociationSchema.parse({ volunteerId });
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}/volunteer`, {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => volunteerAssociationResponseSchema.parse(data),
  });
  return result.volunteer;
}

export async function listVolunteerNames(): Promise<Array<{ id: string; name: string }>> {
  const result = await requestJson("/api/volunteers/names", {
    parser: (data) => volunteerNamesResponseSchema.parse(data),
  });
  return result.volunteers;
}
