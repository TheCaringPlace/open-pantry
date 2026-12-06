import { type IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";

export async function refreshIncomeBands(
  persistence: Persistence,
  actorId: string,
  settings: IncomeBandSettings,
): Promise<void> {
  await persistence.peopleRepository.refreshIncomeBands(
    actorId,
    settings,
    new Date().toISOString(),
  );
}
