import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { Download, Paperclip, Trash2 } from "lucide-preact";
import type { Attachment, AttachmentEntityType } from "@thecaringplace/open-pantry-contracts";
import { attachmentSchema } from "@thecaringplace/open-pantry-contracts";
import { Button, Notice } from "@thecaringplace/open-pantry-ui";
import { AdminCard } from "../components/AdminCard.js";
import { z } from "zod";

const acceptedFiles =
  ".pdf,.doc,.docx,.odt,.rtf,.txt,.xls,.xlsx,.ods,.csv,.tsv,.png,.jpg,.jpeg,.gif,.webp,.bmp,.tif,.tiff,.avif,.heic,.heif";
const maxBytes = 20 * 1024 * 1024;

export function EntityAttachmentsPanel({
  entityType,
  entityId,
}: {
  entityType: AttachmentEntityType;
  entityId: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [tagOptions, setTagOptions] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [items, tags] = await Promise.all([
      requestJson(
        `/${entityType === "person" ? "people" : "visits"}/${encodeURIComponent(entityId)}/attachments`,
      ),
      requestJson("/attachment-tags"),
    ]);
    setAttachments(z.array(attachmentSchema).parse(items));
    setTagOptions(z.array(z.string()).parse(tags));
  }, [entityId, entityType]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void refresh()
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Unable to load attachments.");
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
  }, [refresh]);

  async function uploadFiles(files: FileList | File[]) {
    const selected = Array.from(files);
    if (!selected.length) {
      return;
    }
    setBusy(true);
    setError(null);
    let uploadedAny = false;
    try {
      for (const [index, file] of selected.entries()) {
        if (file.size > maxBytes) {
          throw new Error(`${file.name} is larger than 20 MB.`);
        }
        setUploadStatus(`Uploading ${index + 1} of ${selected.length}: ${file.name}`);
        await requestJson(
          `/${entityType === "person" ? "people" : "visits"}/${encodeURIComponent(entityId)}/attachments`,
          {
            method: "POST",
            headers: {
              "content-type": "application/octet-stream",
              "x-attachment-filename": encodeURIComponent(file.name),
              "x-attachment-description": encodeURIComponent(description),
              "x-attachment-tags": encodeURIComponent(JSON.stringify(selectedTags)),
            },
            body: file,
          },
        );
        uploadedAny = true;
      }
      setDescription("");
      setSelectedTags([]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload attachment.");
    } finally {
      if (uploadedAny) {
        await refresh().catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : "Unable to refresh attachments.");
        });
      }
      setUploadStatus("");
      setBusy(false);
    }
  }

  async function updateAttachment(attachment: Attachment, nextDescription: string, tags: string[]) {
    setBusy(true);
    setError(null);
    try {
      await requestJson(`/attachments/${encodeURIComponent(attachment.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ description: nextDescription, tags }),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update attachment details.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAttachment(attachment: Attachment) {
    if (!window.confirm(`Delete ${attachment.originalName}? This cannot be undone.`)) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await requestNoContent(`/attachments/${encodeURIComponent(attachment.id)}`, {
        method: "DELETE",
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete attachment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminCard class="max-w-7xl space-y-5">
      <section aria-labelledby={`${entityType}-attachments-heading`} class="space-y-4">
        <div>
          <h2 class="text-lg font-semibold text-slate-900" id={`${entityType}-attachments-heading`}>
            Attachments
          </h2>
          <p class="mt-1 text-sm text-slate-600">Add supporting documents or images.</p>
        </div>
        {error && (
          <Notice role="alert" tone="warning">
            {error}
          </Notice>
        )}
        <div
          aria-label="Attachment upload drop area"
          class={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${dragging ? "border-brand-primary bg-sky-50" : "border-slate-300 bg-slate-50"}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (event.dataTransfer) {
              void uploadFiles(event.dataTransfer.files);
            }
          }}
        >
          <Paperclip aria-hidden="true" class="mx-auto mb-2 text-brand-primary" size={24} />
          <p class="font-semibold text-slate-800">Drag and drop files here</p>
          <p class="mt-1 text-sm text-slate-600">
            or choose files · PDF, documents, spreadsheets, or images · up to 20 MB each
          </p>
          <input
            accept={acceptedFiles}
            aria-label="Choose attachments"
            class="sr-only"
            multiple
            onChange={(event) => {
              const input = event.currentTarget;
              if (input.files) {
                const files = Array.from(input.files);
                input.value = "";
                void uploadFiles(files);
              }
            }}
            ref={fileInput}
            type="file"
          />
          <Button
            class="mt-3"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
            type="button"
            variant="secondary"
          >
            {busy ? "Uploading…" : "Choose files"}
          </Button>
          {uploadStatus && (
            <p aria-live="polite" class="mt-2 text-sm text-slate-600">
              {uploadStatus}
            </p>
          )}
          <label class="mx-auto mt-4 block max-w-xl space-y-1 text-left">
            <span class="text-sm font-semibold text-slate-700">
              Description <span class="font-normal">(optional)</span>
            </span>
            <input
              class="w-full rounded-lg border border-slate-300 px-3 py-2"
              maxLength={2000}
              onInput={(event) => setDescription(event.currentTarget.value)}
              value={description}
            />
          </label>
          {tagOptions.length > 0 && (
            <fieldset class="mx-auto mt-3 max-w-xl text-left">
              <legend class="text-sm font-semibold text-slate-700">
                Tags <span class="font-normal">(optional)</span>
              </legend>
              <div class="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                {tagOptions.map((tag) => (
                  <label class="flex items-center gap-2 text-sm" key={tag}>
                    <input
                      checked={selectedTags.includes(tag)}
                      onChange={(event) =>
                        setSelectedTags((current) =>
                          event.currentTarget.checked
                            ? [...current, tag]
                            : current.filter((value) => value !== tag),
                        )
                      }
                      type="checkbox"
                    />
                    {tag}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </div>
        <div aria-live="polite" class="space-y-3">
          {loading && <p class="text-sm text-slate-500">Loading attachments…</p>}
          {!loading && attachments.length === 0 && (
            <p class="text-sm text-slate-500">No attachments yet.</p>
          )}
          {!loading &&
            attachments.length > 0 &&
            attachments.map((attachment) => (
              <AttachmentItem
                attachment={attachment}
                busy={busy}
                onDelete={() => void deleteAttachment(attachment)}
                onSave={(nextDescription, tags) =>
                  void updateAttachment(attachment, nextDescription, tags)
                }
                tagOptions={tagOptions}
                key={attachment.id}
              />
            ))}
        </div>
      </section>
    </AdminCard>
  );
}

function AttachmentItem({
  attachment,
  tagOptions,
  busy,
  onSave,
  onDelete,
}: {
  attachment: Attachment;
  tagOptions: string[];
  busy: boolean;
  onSave: (description: string, tags: string[]) => void;
  onDelete: () => void;
}) {
  const [description, setDescription] = useState(attachment.description);
  const [tags, setTags] = useState(attachment.tags);
  const dirty =
    description !== attachment.description || tags.join("\0") !== attachment.tags.join("\0");
  return (
    <article class="space-y-3 rounded-lg border border-slate-200 p-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0 flex-1">
          <p class="break-all font-medium text-slate-900">{attachment.originalName}</p>
          <p class="text-xs text-slate-500">
            {formatBytes(attachment.sizeBytes)} · added{" "}
            {new Date(attachment.createdAt).toLocaleDateString()}
          </p>
        </div>
        <div class="flex gap-2">
          <a
            aria-label={`Download ${attachment.originalName}`}
            class="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            href={`/api/attachments/${encodeURIComponent(attachment.id)}/download`}
          >
            <Download aria-hidden="true" size={16} /> Download
          </a>
          {attachment.canModify && (
            <Button
              aria-label={`Delete ${attachment.originalName}`}
              disabled={busy}
              onClick={onDelete}
              size="icon"
              type="button"
              variant="danger-outline"
            >
              <Trash2 aria-hidden="true" size={16} />
            </Button>
          )}
        </div>
      </div>
      {attachment.canModify ? (
        <div class="space-y-2">
          <label class="block space-y-1">
            <span class="text-xs font-semibold text-slate-700">Description</span>
            <input
              class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              maxLength={2000}
              onInput={(event) => setDescription(event.currentTarget.value)}
              value={description}
            />
          </label>
          {(tagOptions.length > 0 || attachment.tags.length > 0) && (
            <fieldset>
              <legend class="text-xs font-semibold text-slate-700">Tags</legend>
              <div class="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                {[...new Set([...tagOptions, ...attachment.tags])].map((tag) => (
                  <label class="flex items-center gap-2 text-sm" key={tag}>
                    <input
                      checked={tags.includes(tag)}
                      onChange={(event) =>
                        setTags((current) =>
                          event.currentTarget.checked
                            ? [...current, tag]
                            : current.filter((value) => value !== tag),
                        )
                      }
                      type="checkbox"
                    />
                    {tag}
                    {!tagOptions.includes(tag) && (
                      <span class="text-xs text-slate-500">(no longer available)</span>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {dirty && (
            <Button
              disabled={busy}
              onClick={() => onSave(description, tags)}
              type="button"
              variant="secondary"
            >
              Save details
            </Button>
          )}
        </div>
      ) : (
        <div class="space-y-1 text-sm text-slate-700">
          {attachment.description && <p class="whitespace-pre-wrap">{attachment.description}</p>}
          {attachment.tags.length > 0 && (
            <p class="flex flex-wrap gap-1">
              {attachment.tags.map((tag) => (
                <span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs" key={tag}>
                  {tag}
                </span>
              ))}
            </p>
          )}
        </div>
      )}
    </article>
  );
}

async function requestResponse(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, { ...init, credentials: "same-origin" });
  if (!response.ok) {
    let message = `Request failed (${response.status}).`;
    try {
      const body = z
        .object({ detail: z.string().optional(), message: z.string().optional() })
        .safeParse(await response.json());
      if (body.success) {
        message = body.data.detail ?? body.data.message ?? message;
      }
    } catch {
      /* use the status fallback */
    }
    throw new Error(message);
  }
  return response;
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await requestResponse(path, init);
  return response.json();
}

async function requestNoContent(path: string, init?: RequestInit): Promise<void> {
  await requestResponse(path, init);
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
