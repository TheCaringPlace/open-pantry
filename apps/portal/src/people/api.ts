import type {
  PeopleSearchResponse,
  Person,
  PersonCreate,
  PersonAssociationInput,
  PersonListQuery,
  PersonRole,
  PersonSelfUpdate,
  PersonUpdate,
  VolunteerBadgeIssueResponse,
  VolunteerBadgeStatusResponse,
  ClientBadgeIssueResponse,
  ClientBadgeStatusResponse,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";

export type { PersonSelfUpdate } from "@thecaringplace/open-pantry-contracts";

const personListApiParams = (query: PersonListQuery) => ({
  ...paginationApiParams(query),
  ...(query.role ? { role: query.role } : {}),
});

export const listPeoplePage = (query: PersonListQuery): Promise<PagedResult<Person>> =>
  pantryApiClient
    .GET("/api/people", {
      params: { query: personListApiParams(query) },
    })
    .then(unwrapApiResponse);

export const listPeopleByRolePage = (
  query: PersonListQuery,
  role: PersonRole,
): Promise<PagedResult<Person>> =>
  pantryApiClient
    .GET("/api/people", {
      params: { query: { ...personListApiParams(query), role } },
    })
    .then(unwrapApiResponse);

export const getPerson = (id: string): Promise<Person> =>
  pantryApiClient.GET("/api/people/{id}", { params: { path: { id } } }).then(unwrapApiResponse);

export const searchPeople = (search: string): Promise<PeopleSearchResponse> =>
  pantryApiClient
    .GET("/api/people/search", { params: { query: { search } } })
    .then(unwrapApiResponse);

export const createPerson = (input: PersonCreate): Promise<Person> =>
  pantryApiClient.POST("/api/people", { body: input }).then(unwrapApiResponse);

export const updatePerson = (id: string, input: PersonUpdate): Promise<Person> =>
  pantryApiClient
    .PATCH("/api/people/{id}", { params: { path: { id } }, body: input })
    .then(unwrapApiResponse);

export const getVolunteerBadge = (id: string): Promise<VolunteerBadgeStatusResponse> =>
  pantryApiClient
    .GET("/api/people/{id}/badge", { params: { path: { id } } })
    .then(unwrapApiResponse);

export const issueVolunteerBadge = (id: string): Promise<VolunteerBadgeIssueResponse> =>
  pantryApiClient
    .POST("/api/people/{id}/badge", { params: { path: { id } } })
    .then(unwrapApiResponse);

export const revokeVolunteerBadge = (id: string): Promise<void> =>
  pantryApiClient
    .DELETE("/api/people/{id}/badge", { params: { path: { id } } })
    .then(unwrapApiResponse)
    .then(() => undefined);

export const getClientBadge = (id: string): Promise<ClientBadgeStatusResponse> =>
  pantryApiClient
    .GET("/api/people/{id}/client-badge", { params: { path: { id } } })
    .then(unwrapApiResponse);

export const issueClientBadge = (id: string): Promise<ClientBadgeIssueResponse> =>
  pantryApiClient
    .POST("/api/people/{id}/client-badge", { params: { path: { id } } })
    .then(unwrapApiResponse);

export const revokeClientBadge = (id: string): Promise<void> =>
  pantryApiClient
    .DELETE("/api/people/{id}/client-badge", { params: { path: { id } } })
    .then(unwrapApiResponse)
    .then(() => undefined);

export const deletePerson = (id: string): Promise<void> =>
  pantryApiClient
    .DELETE("/api/people/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse)
    .then(() => undefined);

export const getCurrentPerson = (): Promise<Person | null> =>
  pantryApiClient
    .GET("/api/me/person")
    .then(unwrapApiResponse)
    .then(({ person }) => person);

export async function updateCurrentPerson(input: PersonSelfUpdate): Promise<Person> {
  const { person } = await pantryApiClient
    .PATCH("/api/me/person", { body: input })
    .then(unwrapApiResponse);
  if (!person) {
    throw new Error("Your account is not associated with a person record.");
  }
  return person;
}

export const getPersonForUser = (userId: string): Promise<Person | null> =>
  pantryApiClient
    .GET("/api/users/{id}/person", { params: { path: { id: userId } } })
    .then(unwrapApiResponse)
    .then(({ person }) => person);

export const associateUserWithPerson = (
  userId: string,
  personId: string | null,
): Promise<Person | null> => {
  const body: PersonAssociationInput = { personId };
  return pantryApiClient
    .PUT("/api/users/{id}/person", { params: { path: { id: userId } }, body })
    .then(unwrapApiResponse)
    .then(({ person }) => person);
};

export async function listPeopleNames(
  role: PersonRole = "volunteer",
): Promise<Array<{ id: string; name: string }>> {
  const result = await listPeopleByRolePage({ cursor: null, search: null }, role);
  return result.items.map((person) => ({
    id: person.id,
    name:
      [person.firstName, person.middleName, person.lastName].filter(Boolean).join(" ") || person.id,
  }));
}
