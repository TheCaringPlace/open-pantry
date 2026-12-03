import {
  fieldEntitySchema,
  formsConfigurationSchema,
  formsResponseSchema,
  type FormsConfiguration,
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";
import { requestJson } from "@thecaringplace/open-pantry-api-client";

export type FieldEntity = (typeof fieldEntitySchema)["_output"];
export type FormField = FormsResponse["forms"][FieldEntity]["fields"][number];

function getForms(): Promise<FormsResponse> {
  return requestJson("/api/forms", {
    parser: (data) => formsResponseSchema.parse(data),
  });
}

export function getFormsConfiguration(): Promise<FormsConfiguration> {
  return requestJson("/api/forms/configuration", {
    parser: (data) => formsConfigurationSchema.parse(data),
  });
}

export function saveFormsConfiguration(input: unknown): Promise<FormsConfiguration> {
  const body = formsConfigurationSchema.parse(input);
  return requestJson("/api/forms/configuration", {
    method: "PUT",
    body: JSON.stringify(body),
    parser: (data) => formsConfigurationSchema.parse(data),
  });
}

export async function listFieldDefinitions(entityType: FieldEntity): Promise<FormField[]> {
  const { forms } = await getForms();
  return forms[entityType].fields;
}
