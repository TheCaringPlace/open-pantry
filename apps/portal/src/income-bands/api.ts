import { requestJson } from "@thecaringplace/open-pantry-api-client";
import {
  incomeBandSettingsSchema,
  type IncomeBandSettings,
} from "@thecaringplace/open-pantry-contracts";

export async function getIncomeBandSettings(): Promise<IncomeBandSettings> {
  return requestJson("/api/income-bands", {
    parser: (data) => incomeBandSettingsSchema.parse(data),
  });
}

export async function saveIncomeBandSettings(
  settings: IncomeBandSettings,
): Promise<IncomeBandSettings> {
  const body = incomeBandSettingsSchema.parse(settings);
  return requestJson("/api/income-bands", {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => incomeBandSettingsSchema.parse(data),
  });
}
