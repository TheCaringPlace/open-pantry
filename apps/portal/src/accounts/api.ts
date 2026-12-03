import {
  paginationQuerySchema,
  userDetailResponseSchema,
  userListResponseSchema,
  userCreateSchema,
  userDeleteRequestSchema,
  userDeleteResponseSchema,
  userUpdateSchema,
  userBanRequestSchema,
  type PaginationQuery,
  type User,
  type UserBanRequest,
  type UserCreateInput,
  type UserUpdateInput,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";
import { paginationSearchParams, type PagedResult } from "../shared/pagination.js";

export type { User, UserCreateInput, UserUpdateInput } from "@thecaringplace/open-pantry-contracts";

export async function listUsersPage(query: PaginationQuery): Promise<PagedResult<User>> {
  const parsedQuery = paginationQuerySchema.parse(query);
  return requestJson(`/api/users?${paginationSearchParams(parsedQuery)}`, {
    parser: (data) => userListResponseSchema.parse(data),
  });
}

export async function getUser(userId: string): Promise<User> {
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}`, {
    parser: (data) => userDetailResponseSchema.parse(data),
  });
  return result.user;
}

export async function createUser(input: UserCreateInput): Promise<User> {
  const body = userCreateSchema.parse(input);
  const result = await requestJson("/api/users", {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => userDetailResponseSchema.parse(data),
  });
  return result.user;
}

export async function updateUser(userId: string, input: UserUpdateInput): Promise<User> {
  const body = userUpdateSchema.parse(input);
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
    parser: (data) => userDetailResponseSchema.parse(data),
  });
  return result.user;
}

export async function banUser(userId: string, input: UserBanRequest): Promise<User> {
  const body = userBanRequestSchema.parse(input);
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}/ban`, {
    method: "POST",
    body: JSON.stringify(body),
    parser: (data) => userDetailResponseSchema.parse(data),
  });
  return result.user;
}

export async function unbanUser(userId: string): Promise<User> {
  const result = await requestJson(`/api/users/${encodeURIComponent(userId)}/ban`, {
    method: "DELETE",
    parser: (data) => userDetailResponseSchema.parse(data),
  });
  return result.user;
}

export async function deleteUsers(userIds: string[]): Promise<string[]> {
  const body = userDeleteRequestSchema.parse({ userIds });
  const result = await requestJson("/api/users", {
    method: "DELETE",
    body: JSON.stringify(body),
    parser: (data) => userDeleteResponseSchema.parse(data),
  });
  return result.deleted;
}

export function displayRole(role: string): string {
  const [first, ...rest] = role;
  return first ? first.toUpperCase() + rest.join("") : role;
}
