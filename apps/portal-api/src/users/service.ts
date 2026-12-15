import type { PantryAuth } from "@thecaringplace/open-pantry-auth";

export interface CreateUserInput {
  email: string;
  password: string;
  name: string;
  role?: "user" | "admin";
}

export function createUser(
  auth: PantryAuth,
  input: CreateUserInput,
): ReturnType<PantryAuth["api"]["createUser"]> {
  return auth.api.createUser({ body: input });
}
