import type {
  PeopleSearchResponse,
  PeopleHouseholdSearchResponse,
  Person,
  PersonCreate,
  PersonListItem,
  PersonListQuery,
  PersonRole,
  PersonSelfUpdate,
  PersonUpdate,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";

export type { PersonSelfUpdate } from "@thecaringplace/open-pantry-contracts";

function personListApiParams(query: PersonListQuery) {
  return {
    ...paginationApiParams(query),
    ...(query.role ? { role: query.role } : {}),
    ...(query.householdId ? { householdId: query.householdId } : {}),
  };
}

export function listPeoplePage(query: PersonListQuery): Promise<PagedResult<PersonListItem>> {
  return pantryApiClient
    .GET("/api/people", {
      params: { query: personListApiParams(query) },
    })
    .then(unwrapApiResponse);
}

export function listPeopleByRolePage(
  query: PersonListQuery,
  role: PersonRole,
): Promise<PagedResult<PersonListItem>> {
  return pantryApiClient
    .GET("/api/people", {
      params: { query: { ...personListApiParams(query), role } },
    })
    .then(unwrapApiResponse);
}

export function getPerson(id: string): Promise<Person> {
  return pantryApiClient
    .GET("/api/people/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export function searchPeople(search: string): Promise<PeopleSearchResponse> {
  return pantryApiClient
    .GET("/api/people/search", { params: { query: { search } } })
    .then(unwrapApiResponse);
}

export function searchPeopleAndHouseholds(search: string): Promise<PeopleHouseholdSearchResponse> {
  return pantryApiClient
    .GET("/api/people/household-search", { params: { query: { search } } })
    .then(unwrapApiResponse);
}

export function createPerson(input: PersonCreate): Promise<Person> {
  return pantryApiClient.POST("/api/people", { body: input }).then(unwrapApiResponse);
}

export function updatePerson(id: string, input: PersonUpdate): Promise<Person> {
  return pantryApiClient
    .PATCH("/api/people/{id}", { params: { path: { id } }, body: input })
    .then(unwrapApiResponse);
}

export async function deletePerson(id: string): Promise<void> {
  await pantryApiClient
    .DELETE("/api/people/{id}", { params: { path: { id } } })
    .then(unwrapApiResponse);
}

export async function getCurrentPerson(): Promise<Person | null> {
  return pantryApiClient
    .GET("/api/me/person")
    .then(unwrapApiResponse)
    .then(({ person }) => person);
}

export async function updateCurrentPerson(input: PersonSelfUpdate): Promise<Person> {
  const { person } = await pantryApiClient
    .PATCH("/api/me/person", { body: input })
    .then(unwrapApiResponse);
  if (!person) {
    throw new Error("Your account is not associated with a person record.");
  }
  return person;
}

export async function getPersonForUser(userId: string): Promise<Person | null> {
  return pantryApiClient
    .GET("/api/users/{id}/person", { params: { path: { id: userId } } })
    .then(unwrapApiResponse)
    .then(({ person }) => person);
}

export async function associateUserWithPerson(
  userId: string,
  personId: string | null,
): Promise<Person | null> {
  return pantryApiClient
    .PUT("/api/users/{id}/person", { params: { path: { id: userId } }, body: { personId } })
    .then(unwrapApiResponse)
    .then(({ person }) => person);
}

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
