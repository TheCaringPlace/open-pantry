import {
  paginationQuerySchema,
  type UserBanRequest,
  type UserCreateInput,
  type UserDeleteRequest,
  type PaginationQuery,
  type User,
  type UserUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import { paginationApiParams, type PagedResult } from "../shared/pagination.js";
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

export async function banUser(userId: string, input: UserBanRequest): Promise<User> {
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

export async function resendInvite(userId: string): Promise<User> {
  const result = await pantryApiClient
    .POST("/api/users/{id}/resend-invite", { params: { path: { id: userId } } })
    .then(unwrapApiResponse);
  return result.user;
}

export async function deleteUsers(userIds: string[]): Promise<string[]> {
  const body: UserDeleteRequest = { userIds };
  const result = await pantryApiClient.DELETE("/api/users", { body }).then(unwrapApiResponse);
  return result.deleted;
}

export function displayRole(role: string): string {
  const [first, ...rest] = role;
  return first ? first.toUpperCase() + rest.join("") : role;
}
