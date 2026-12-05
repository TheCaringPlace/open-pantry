import { useCallback, useEffect, useState } from "preact/hooks";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import type { Note, NoteEntityType } from "@thecaringplace/open-pantry-contracts";
import { AdminCard } from "../components/AdminCard.js";
import { createNote, deleteNote, listNotes, updateNote } from "./api.js";

export function EntityNotesPanel({
  entityId,
  entityType,
}: {
  entityId: string;
  entityType: NoteEntityType;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setNotes(await listNotes(entityType, entityId));
  }, [entityId, entityType]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void listNotes(entityType, entityId)
      .then((result) => {
        if (active) {
          setNotes(result);
        }
        return result;
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load notes.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [entityId, entityType]);

  async function addNote(event: SubmitEvent) {
    event.preventDefault();
    if (!draft.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createNote(entityType, entityId, draft);
      setDraft("");
      await refresh();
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
      await updateNote(noteId, editDraft);
      setEditingId(null);
      await refresh();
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
      await deleteNote(note.id);
      await refresh();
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
        {error && <Notice role="alert" tone="warning">{error}</Notice>}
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
          {loading ? (
            <p class="text-sm text-slate-500">Loading notes…</p>
          ) : notes.length === 0 ? (
            <p class="text-sm text-slate-500">No notes yet.</p>
          ) : (
            notes.map((note) => (
              <article class="space-y-3 rounded-lg border border-slate-200 p-4" key={note.id}>
                <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <time dateTime={note.createdAt}>Added {formatDate(note.createdAt)}</time>
                  {note.updatedAt !== note.createdAt && (
                    <time dateTime={note.updatedAt}>Updated {formatDate(note.updatedAt)}</time>
                  )}
                </div>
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
                      <Button disabled={busy || !editDraft.trim()} onClick={() => void saveEdit(note.id)} type="button" variant="primary">
                        Save
                      </Button>
                      <Button disabled={busy} onClick={() => setEditingId(null)} type="button" variant="secondary">
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p class="whitespace-pre-wrap break-words text-sm text-slate-800">{note.note}</p>
                )}
                {note.canModify && editingId !== note.id && (
                  <div class="flex gap-2">
                    <Button
                      disabled={busy}
                      onClick={() => {
                        setEditingId(note.id);
                        setEditDraft(note.note);
                      }}
                      type="button"
                      variant="secondary"
                    >
                      Edit
                    </Button>
                    <Button disabled={busy} onClick={() => void removeNote(note)} type="button" variant="secondary">
                      Delete
                    </Button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </AdminCard>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}
