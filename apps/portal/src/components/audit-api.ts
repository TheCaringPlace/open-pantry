import { userNamesResponseSchema } from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

const actorNamePromises = new Map<string, Promise<string>>();

export async function resolveAuditActorNames(ids: string[]): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(ids)];
  const missingIds = uniqueIds.filter((id) => !actorNamePromises.has(id));

  if (missingIds.length > 0) {
    const query = new URLSearchParams();
    for (const id of missingIds) {
      query.append("ids", id);
    }
    const responsePromise = requestJson(`/api/users/names?${query.toString()}`).then((response) => {
      const parsed = userNamesResponseSchema.safeParse(response);
      if (!parsed.success) {
        throw new Error("The user name lookup response was invalid.");
      }
      return new Map(parsed.data.users.map((user) => [user.id, user.name]));
    });

    for (const id of missingIds) {
      actorNamePromises.set(
        id,
        responsePromise.then(
          (names) => names.get(id) ?? id,
          () => {
            actorNamePromises.delete(id);
            return id;
          },
        ),
      );
    }
  }

  const entries = await Promise.all(
    uniqueIds.map(async (id) => [id, await actorNamePromises.get(id)!] as const),
  );
  return Object.fromEntries(entries);
}
