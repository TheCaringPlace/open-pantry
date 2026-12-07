import type { Note, NoteEntityType, NoteInput } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export function listNotes(entityType: NoteEntityType, entityId: string): Promise<Note[]> {
  switch (entityType) {
    case "person":
      return pantryApiClient
        .GET("/api/people/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse);
    case "visit":
      return pantryApiClient
        .GET("/api/visits/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse);
    case "campaign":
      return pantryApiClient
        .GET("/api/campaigns/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse);
    case "donation":
      return pantryApiClient
        .GET("/api/donations/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse);
    default:
      throw new Error("Unsupported note entity type.");
  }
}

export function createNote(
  entityType: NoteEntityType,
  entityId: string,
  note: string,
): Promise<Note> {
  const body: NoteInput = { note };
  switch (entityType) {
    case "person":
      return pantryApiClient
        .POST("/api/people/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse);
    case "visit":
      return pantryApiClient
        .POST("/api/visits/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse);
    case "campaign":
      return pantryApiClient
        .POST("/api/campaigns/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse);
    case "donation":
      return pantryApiClient
        .POST("/api/donations/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse);
    default:
      throw new Error("Unsupported note entity type.");
  }
}

export function updateNote(noteId: string, note: string): Promise<Note> {
  const body: NoteInput = { note };
  return pantryApiClient
    .PATCH("/api/notes/{noteId}", { params: { path: { noteId } }, body })
    .then(unwrapApiResponse);
}

export async function deleteNote(noteId: string): Promise<void> {
  await pantryApiClient
    .DELETE("/api/notes/{noteId}", { params: { path: { noteId } } })
    .then(unwrapApiResponse);
}
