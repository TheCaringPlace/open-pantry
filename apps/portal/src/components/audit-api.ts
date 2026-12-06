import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

const actorNamePromises = new Map<string, Promise<string>>();

export async function resolveAuditActorNames(ids: string[]): Promise<Record<string, string>> {
  const uniqueIds = [...new Set(ids)];
  const missingIds = uniqueIds.filter((id) => !actorNamePromises.has(id));

  if (missingIds.length > 0) {
    const responsePromise = pantryApiClient
      .GET("/api/users/names", { params: { query: { ids: missingIds } } })
      .then(unwrapApiResponse)
      .then((response) => new Map(response.users.map((user) => [user.id, user.name])));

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
    uniqueIds.map(async (id) => [id, (await actorNamePromises.get(id)) ?? id] as const),
  );
  return Object.fromEntries(entries);
}
