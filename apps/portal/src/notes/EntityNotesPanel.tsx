import { Pencil, Trash2 } from "lucide-preact";
import { useMemo, useState } from "preact/hooks";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
import { getQueryErrorMessage } from "@thecaringplace/open-pantry-query";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import type { Note, NoteEntityType } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { useAuditActorNames } from "../components/useAuditActorNames.js";
import { createNote, deleteNote, listNotes, updateNote } from "./api.js";

export function EntityNotesPanel({
  entityId,
  entityType,
}: {
  entityId: string;
  entityType: NoteEntityType;
}) {
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const notesQuery = useQuery({
    queryKey: ["notes", entityType, entityId],
    queryFn: () => listNotes(entityType, entityId),
  });
  const notes = notesQuery.data ?? EMPTY_NOTES;
  const loading = notesQuery.isPending;
  const actorIds = useMemo(
    () => [...new Set(notes.flatMap(({ createdBy }) => (createdBy ? [createdBy] : [])))],
    [notes],
  );
  const actorNames = useAuditActorNames(actorIds);
  const loadError = getQueryErrorMessage(
    notesQuery.error,
    notesQuery.isError,
    "Unable to load notes.",
  );

  const addMutation = useMutation({
    mutationFn: (note: string) => createNote(entityType, entityId, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes", entityType, entityId] }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ noteId, note }: { noteId: string; note: string }) => updateNote(noteId, note),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes", entityType, entityId] }),
  });
  const deleteMutation = useMutation({
    mutationFn: (noteId: string) => deleteNote(noteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notes", entityType, entityId] }),
  });

  async function addNote(event: SubmitEvent) {
    event.preventDefault();
    if (!draft.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addMutation.mutateAsync(draft);
      setDraft("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to add note.");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(noteId: string) {
    if (!editDraft.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateMutation.mutateAsync({ noteId, note: editDraft });
      setEditingId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update note.");
    } finally {
      setBusy(false);
    }
  }

  async function removeNote(note: Note) {
    if (!window.confirm("Delete this note? This cannot be undone.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteMutation.mutateAsync(note.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete note.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminCard class="max-w-7xl space-y-5">
      <section aria-labelledby={`${entityType}-notes-heading`} class="space-y-4">
        <h2 class="text-lg font-semibold text-slate-900" id={`${entityType}-notes-heading`}>
          Notes
        </h2>
        {(error ?? loadError) && (
          <Notice role="alert" tone="warning">
            {error ?? loadError}
          </Notice>
        )}
        <form class="space-y-3" onSubmit={(event) => void addNote(event)}>
          <label class="block space-y-1.5">
            <span class="text-sm font-semibold text-slate-700">Add a note</span>
            <textarea
              class="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
              maxLength={10_000}
              onInput={(event) => setDraft(event.currentTarget.value)}
              required
              value={draft}
            />
          </label>
          <Button disabled={busy || !draft.trim()} type="submit" variant="primary">
            Add note
          </Button>
        </form>
        <div aria-live="polite" class="space-y-3">
          {loading && <p class="text-sm text-slate-500">Loading notes…</p>}
          {!loading && notes.length === 0 && <p class="text-sm text-slate-500">No notes yet.</p>}
          {notes.length > 0 &&
            notes.map((note) => (
              <article class="space-y-3 rounded-lg border border-slate-200 p-4" key={note.id}>
                {editingId === note.id ? (
                  <div class="space-y-3">
                    <textarea
                      aria-label="Edit note"
                      class="min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2"
                      maxLength={10_000}
                      onInput={(event) => setEditDraft(event.currentTarget.value)}
                      value={editDraft}
                    />
                    <div class="flex gap-2">
                      <Button
                        disabled={busy || !editDraft.trim()}
                        onClick={() => void saveEdit(note.id)}
                        type="button"
                        variant="primary"
                      >
                        Save
                      </Button>
                      <Button
                        disabled={busy}
                        onClick={() => setEditingId(null)}
                        type="button"
                        variant="secondary"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p class="whitespace-pre-wrap break-words text-sm text-slate-800">{note.note}</p>
                )}
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>
                      by {formatActor(note.createdBy, actorNames)} on{" "}
                      <time dateTime={note.createdAt}>{formatDate(note.createdAt)}</time>
                    </span>
                    {note.updatedAt !== note.createdAt && (
                      <time class="text-slate-400" dateTime={note.updatedAt}>
                        Updated {formatDate(note.updatedAt)}
                      </time>
                    )}
                  </div>
                  {note.canModify && editingId !== note.id && (
                    <div class="flex items-center gap-1">
                      <Button
                        aria-label="Edit note"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(note.id);
                          setEditDraft(note.note);
                        }}
                        size="icon"
                        title="Edit note"
                        type="button"
                        variant="secondary"
                      >
                        <Pencil aria-hidden="true" size={16} />
                      </Button>
                      <Button
                        aria-label="Delete note"
                        disabled={busy}
                        onClick={() => void removeNote(note)}
                        size="icon"
                        title="Delete note"
                        type="button"
                        variant="secondary"
                      >
                        <Trash2 aria-hidden="true" size={16} />
                      </Button>
                    </div>
                  )}
                </div>
              </article>
            ))}
        </div>
      </section>
    </AdminCard>
  );
}

const EMPTY_NOTES: Note[] = [];

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "short" }).format(new Date(value));
}

function formatActor(createdBy: string | null, names: Record<string, string>) {
  return createdBy ? (names[createdBy] ?? "Unknown user") : "System / legacy";
}
