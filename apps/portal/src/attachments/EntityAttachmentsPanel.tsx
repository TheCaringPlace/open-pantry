import { useRef, useState } from "preact/hooks";
import { Check, Download, Pencil, Paperclip, Trash2, X } from "lucide-preact";
import { useMutation, useQuery, useQueryClient } from "@tanstack/preact-query";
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
  const queryClient = useQueryClient();
  const attachmentsKey = ["attachments", entityType, entityId] as const;
  const attachmentsQuery = useQuery({
    queryKey: attachmentsKey,
    queryFn: async () => {
      const [items, tags] = await Promise.all([
        requestJson(
          `/${entityType === "person" ? "people" : "visits"}/${encodeURIComponent(entityId)}/attachments`,
        ),
        requestJson("/attachment-tags"),
      ]);
      return {
        attachments: z.array(attachmentSchema).parse(items),
        tagOptions: z.array(z.string()).parse(tags),
      };
    },
  });
  const attachments = attachmentsQuery.data?.attachments ?? [];
  const tagOptions = attachmentsQuery.data?.tagOptions ?? [];
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [uploadStatus, setUploadStatus] = useState("");
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uploadMutation = useMutation({
    mutationFn: async ({
      files,
      description: uploadDescription,
      tags,
    }: {
      files: File[];
      description: string;
      tags: string[];
    }) => {
      for (const [index, file] of files.entries()) {
        if (file.size > maxBytes) {
          throw new Error(`${file.name} is larger than 20 MB.`);
        }
        setUploadStatus(`Uploading ${index + 1} of ${files.length}: ${file.name}`);
        await requestJson(
          `/${entityType === "person" ? "people" : "visits"}/${encodeURIComponent(entityId)}/attachments`,
          {
            method: "POST",
            headers: {
              "content-type": "application/octet-stream",
              "x-attachment-filename": encodeURIComponent(file.name),
              "x-attachment-description": encodeURIComponent(uploadDescription),
              "x-attachment-tags": encodeURIComponent(JSON.stringify(tags)),
            },
            body: file,
          },
        );
      }
    },
    onSuccess: () => {
      setDescription("");
      setSelectedTags([]);
    },
    onSettled: async () => {
      setUploadStatus("");
      await queryClient.invalidateQueries({ queryKey: attachmentsKey });
    },
  });
  const updateMutation = useMutation({
    mutationFn: async ({
      attachment,
      description: updatedDescription,
      tags,
    }: {
      attachment: Attachment;
      description: string;
      tags: string[];
    }) =>
      requestJson(`/attachments/${encodeURIComponent(attachment.id)}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ description: updatedDescription, tags }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: attachmentsKey }),
  });
  const deleteMutation = useMutation({
    mutationFn: (attachment: Attachment) =>
      requestNoContent(`/attachments/${encodeURIComponent(attachment.id)}`, {
        method: "DELETE",
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: attachmentsKey }),
  });
  const busy = uploadMutation.isPending || updateMutation.isPending || deleteMutation.isPending;

  async function uploadFiles(files: FileList | File[]) {
    const selected = Array.from(files);
    if (!selected.length) {
      return;
    }
    setError(null);
    try {
      await uploadMutation.mutateAsync({ files: selected, description, tags: selectedTags });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to upload attachment.");
    }
  }

  async function updateAttachment(
    attachment: Attachment,
    nextDescription: string,
    tags: string[],
  ): Promise<boolean> {
    setError(null);
    try {
      await updateMutation.mutateAsync({
        attachment,
        description: nextDescription,
        tags,
      });
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update attachment details.");
      return false;
    }
  }

  async function deleteAttachment(attachment: Attachment) {
    if (!window.confirm(`Delete ${attachment.originalName}? This cannot be undone.`)) {
      return;
    }
    setError(null);
    try {
      await deleteMutation.mutateAsync(attachment);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to delete attachment.");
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
          {(attachmentsQuery.isLoading || attachmentsQuery.isFetching) && (
            <p class="text-sm text-slate-500">Loading attachments…</p>
          )}
          {attachmentsQuery.isError && !error && (
            <div class="flex items-center gap-3">
              <p class="text-sm text-rose-700" role="alert">
                {attachmentsQuery.error instanceof Error
                  ? attachmentsQuery.error.message
                  : "Unable to load attachments."}
              </p>
              <Button
                onClick={() => void attachmentsQuery.refetch()}
                type="button"
                variant="secondary"
              >
                Retry
              </Button>
            </div>
          )}
          {!attachmentsQuery.isLoading && !attachmentsQuery.isError && attachments.length === 0 && (
            <p class="text-sm text-slate-500">No attachments yet.</p>
          )}
          {!attachmentsQuery.isLoading &&
            attachments.length > 0 &&
            attachments.map((attachment) => (
              <AttachmentItem
                attachment={attachment}
                busy={busy}
                onDelete={() => void deleteAttachment(attachment)}
                onSave={(nextDescription, tags) =>
                  updateAttachment(attachment, nextDescription, tags)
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
  onSave: (description: string, tags: string[]) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [description, setDescription] = useState(attachment.description);
  const [tags, setTags] = useState(attachment.tags);
  const [editing, setEditing] = useState(false);

  function startEditing() {
    setDescription(attachment.description);
    setTags(attachment.tags);
    setEditing(true);
  }

  function cancelEditing() {
    setDescription(attachment.description);
    setTags(attachment.tags);
    setEditing(false);
  }

  async function saveEditing() {
    if (await onSave(description, tags)) {
      setEditing(false);
    }
  }

  return (
    <article class="space-y-2 rounded-lg border border-slate-200 p-4">
      <p class="break-all font-medium text-slate-900">{attachment.originalName}</p>
      <p class="text-xs text-slate-500">
        {formatBytes(attachment.sizeBytes)} · added{" "}
        {new Date(attachment.createdAt).toLocaleDateString()}
      </p>
      {editing ? (
        <div class="space-y-2">
          <label class="block space-y-1">
            <span class="text-xs font-semibold text-slate-700">Description</span>
            <input
              aria-label={`Description for ${attachment.originalName}`}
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
        </div>
      ) : (
        <>
          <p class="break-words whitespace-pre-wrap text-sm text-slate-700">
            {attachment.description || <span class="text-slate-400">No description</span>}
          </p>
          <p class="break-words text-sm text-slate-700">
            {attachment.tags.length > 0 ? (
              attachment.tags.join(", ")
            ) : (
              <span class="text-slate-400">No tags</span>
            )}
          </p>
        </>
      )}
      <div class="flex flex-wrap items-center gap-2 pt-1">
        <a
          aria-label={`Download ${attachment.originalName}`}
          class="inline-flex size-9 items-center justify-center rounded-lg bg-brand-primary text-white hover:bg-brand-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
          data-native
          href={`/api/attachments/${encodeURIComponent(attachment.id)}/download`}
          title={`Download ${attachment.originalName}`}
        >
          <Download aria-hidden="true" size={16} />
        </a>
        {attachment.canModify &&
          (editing ? (
            <>
              <Button
                aria-label={`Save ${attachment.originalName}`}
                disabled={busy}
                onClick={() => void saveEditing()}
                size="icon"
                title="Save changes"
                type="button"
                variant="primary"
              >
                <Check aria-hidden="true" size={16} />
              </Button>
              <Button
                aria-label={`Cancel editing ${attachment.originalName}`}
                disabled={busy}
                onClick={cancelEditing}
                size="icon"
                title="Cancel editing"
                type="button"
                variant="secondary"
              >
                <X aria-hidden="true" size={16} />
              </Button>
            </>
          ) : (
            <Button
              aria-label={`Edit ${attachment.originalName}`}
              disabled={busy}
              onClick={startEditing}
              size="icon"
              title="Edit attachment"
              type="button"
              variant="secondary"
            >
              <Pencil aria-hidden="true" size={16} />
            </Button>
          ))}
        {attachment.canModify && (
          <Button
            disabled={busy}
            aria-label={`Delete ${attachment.originalName}`}
            onClick={onDelete}
            size="icon"
            title="Delete attachment"
            type="button"
            variant="danger-outline"
          >
            <Trash2 aria-hidden="true" size={16} />
          </Button>
        )}
      </div>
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
