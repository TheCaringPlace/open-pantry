import { fieldEntitySchema, type FormsResponse } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";
import type { paths } from "@thecaringplace/open-pantry-contracts/generated/api";

export type FormsConfiguration =
  paths["/api/forms/configuration"]["get"]["responses"][200]["content"]["application/json"];
export type FormsConfigurationInput = NonNullable<
  paths["/api/forms/configuration"]["put"]["requestBody"]
>["content"]["application/json"];

export type FieldEntity = (typeof fieldEntitySchema)["_output"];
export type FormField = FormsResponse["forms"][FieldEntity]["fields"][number];

function getForms(): Promise<FormsResponse> {
  return pantryApiClient.GET("/api/forms").then(unwrapApiResponse);
}

export function getFormsConfiguration(): Promise<FormsConfiguration> {
  return pantryApiClient.GET("/api/forms/configuration").then(unwrapApiResponse);
}

export function saveFormsConfiguration(
  input: FormsConfigurationInput,
): Promise<FormsConfiguration> {
  return pantryApiClient.PUT("/api/forms/configuration", { body: input }).then(unwrapApiResponse);
}

export async function listFieldDefinitions(entityType: FieldEntity): Promise<FormField[]> {
  const { forms } = await getForms();
  return forms[entityType].fields;
}
