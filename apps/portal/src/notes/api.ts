import type { Note, NoteEntityType, NoteInput } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

export function listNotes(entityType: NoteEntityType, entityId: string): Promise<Note[]> {
  return entityType === "person"
    ? pantryApiClient
        .GET("/api/people/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse)
    : pantryApiClient
        .GET("/api/visits/{entityId}/notes", { params: { path: { entityId } } })
        .then(unwrapApiResponse);
}

export function createNote(
  entityType: NoteEntityType,
  entityId: string,
  note: string,
): Promise<Note> {
  const body: NoteInput = { note };
  return entityType === "person"
    ? pantryApiClient
        .POST("/api/people/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse)
    : pantryApiClient
        .POST("/api/visits/{entityId}/notes", {
          params: { path: { entityId } },
          body,
        })
        .then(unwrapApiResponse);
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
