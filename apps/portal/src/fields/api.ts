import {
  fieldEntitySchema,
  type FormsConfigurationInput,
  type FormsConfigurationResponse,
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export type FormsConfiguration = FormsConfigurationResponse;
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
