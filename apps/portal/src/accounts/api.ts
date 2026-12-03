import {
  paginationQuerySchema,
  type PaginationQuery,
  type User,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type UserCreateInput = NonNullable<
  paths["/api/users"]["post"]["requestBody"]
>["content"]["application/json"];
export type UserUpdateInput = NonNullable<
  paths["/api/users/{id}"]["patch"]["requestBody"]
>["content"]["application/json"];
type UserBanInput = NonNullable<
  paths["/api/users/{id}/ban"]["post"]["requestBody"]
>["content"]["application/json"];
type UserDeleteInput = NonNullable<
  paths["/api/users"]["delete"]["requestBody"]
>["content"]["application/json"];
export async function listUsersPage(query: PaginationQuery): Promise<PagedResult<User>> {
  const parsedQuery = paginationQuerySchema.parse(query);
  return pantryApiClient
    .GET("/api/users", { params: { query: paginationApiParams(parsedQuery) } })
    .then(unwrapApiResponse);
}

export async function getUser(userId: string): Promise<User> {
  const result = await pantryApiClient
    .GET("/api/users/{id}", { params: { path: { id: userId } } })
    .then(unwrapApiResponse);
  return result.user;
}

export async function createUser(input: UserCreateInput): Promise<User> {
  const result = await pantryApiClient.POST("/api/users", { body: input }).then(unwrapApiResponse);
  return result.user;
}

export async function updateUser(userId: string, input: UserUpdateInput): Promise<User> {
  const result = await pantryApiClient
    .PATCH("/api/users/{id}", {
      params: { path: { id: userId } },
      body: input,
    })
    .then(unwrapApiResponse);
  return result.user;
}

export async function banUser(userId: string, input: UserBanInput): Promise<User> {
  const result = await pantryApiClient
    .POST("/api/users/{id}/ban", { params: { path: { id: userId } }, body: input })
    .then(unwrapApiResponse);
  return result.user;
}

export async function unbanUser(userId: string): Promise<User> {
  const result = await pantryApiClient
    .DELETE("/api/users/{id}/ban", { params: { path: { id: userId } } })
    .then(unwrapApiResponse);
  return result.user;
}

export async function deleteUsers(userIds: string[]): Promise<string[]> {
  const body: UserDeleteInput = { userIds };
  const result = await pantryApiClient.DELETE("/api/users", { body }).then(unwrapApiResponse);
  return result.deleted;
}

export function displayRole(role: string): string {
  const [first, ...rest] = role;
  return first ? first.toUpperCase() + rest.join("") : role;
}
