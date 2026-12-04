import { jsonb, type Persistence } from "@thecaringplace/open-pantry-persistence";
import { userSchema } from "@thecaringplace/open-pantry-contracts";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";
import type { PantryAuth } from "./auth.js";
import { createUser } from "../users/service.js";

export async function ensureBootstrapAdministrator(
  auth: PantryAuth,
  persistence: Persistence,
): Promise<void> {
  const existingUser = await persistence.db.selectFrom("user").select("id").executeTakeFirst();
  if (existingUser) {
    return;
  }

  if (!config.bootstrapAdminEmail || !config.bootstrapAdminPassword) {
    throw new Error(
      "Set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD to initialize Pantry auth.",
    );
  }

  const { user } = await createUser(auth, {
    email: config.bootstrapAdminEmail,
    password: config.bootstrapAdminPassword,
    name: "Pantry administrator",
    role: "admin",
  });
  const now = new Date().toISOString();
  const profile = userSchema.parse({
    id: user.id,
    name: "Pantry administrator",
    email: config.bootstrapAdminEmail,
    emailVerified: true,
    role: "admin",
    status: "active",
    createdBy: null,
    createdAt: now,
    updatedBy: null,
    updatedAt: now,
  });
  await persistence.db
    .updateTable("user")
    .set({ ...profile, recentItems: jsonb(profile.recentItems) })
    .where("id", "=", user.id)
    .execute();
  process.stdout.write("Bootstrap administrator created; sign in to complete initial setup.\n");
}
