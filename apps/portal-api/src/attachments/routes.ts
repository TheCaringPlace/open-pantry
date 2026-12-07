import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import {
  attachmentSchema,
  attachmentUpdateSchema,
  problemDetailsSchema,
  type AttachmentEntityType,
} from "@thecaringplace/open-pantry-contracts";
import type { Persistence } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import { sendProblem } from "@thecaringplace/open-pantry-api-common/http/problem.js";
import { z } from "zod";
import type { PantryAuth } from "../auth/auth.js";
import {
  accessPreHandler,
  authenticatedPreHandler,
  type AuthenticatedContext,
} from "../auth/routes.js";
import { hasResourceAccess } from "../auth/resource-access.js";
import type { SettingsStore } from "../settings/settings-store.js";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const entityParamsSchema = z.object({ entityId: z.string().min(1) }).strict();
const attachmentParamsSchema = z.object({ attachmentId: z.string().min(1) }).strict();
const uploadHeadersSchema = z
  .object({
    "x-attachment-filename": z.string().min(1).max(4096),
    "x-attachment-description": z.string().max(12000).optional().default(""),
    "x-attachment-tags": z.string().max(24000).optional().default("[]"),
  })
  .passthrough();
type AttachmentRow = NonNullable<
  Awaited<ReturnType<Persistence["attachmentRepository"]["getById"]>>
>;

const contentHashIndexes = new Set([
  "attachments_person_content_hash_unique_idx",
  "attachments_visit_content_hash_unique_idx",
]);

function getContentHash(contents: Buffer): string {
  return createHash("sha256").update(contents).digest("hex");
}

function isContentHashConflict(error: unknown): boolean {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    !("constraint" in error)
  ) {
    return false;
  }
  return (
    error.code === "23505" &&
    typeof error.constraint === "string" &&
    contentHashIndexes.has(error.constraint)
  );
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

const acceptedTypes: Record<
  string,
  {
    contentType: string;
    family: "pdf" | "word" | "sheet" | "image" | "rtf" | "text" | "heif";
  }
> = {
  ".pdf": { contentType: "application/pdf", family: "pdf" },
  ".doc": { contentType: "application/msword", family: "word" },
  ".docx": {
    contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    family: "word",
  },
  ".odt": { contentType: "application/vnd.oasis.opendocument.text", family: "word" },
  ".rtf": { contentType: "application/rtf", family: "rtf" },
  ".txt": { contentType: "text/plain", family: "text" },
  ".xls": { contentType: "application/vnd.ms-excel", family: "sheet" },
  ".xlsx": {
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    family: "sheet",
  },
  ".ods": { contentType: "application/vnd.oasis.opendocument.spreadsheet", family: "sheet" },
  ".csv": { contentType: "text/csv", family: "text" },
  ".tsv": { contentType: "text/tab-separated-values", family: "text" },
  ".png": { contentType: "image/png", family: "image" },
  ".jpg": { contentType: "image/jpeg", family: "image" },
  ".jpeg": { contentType: "image/jpeg", family: "image" },
  ".gif": { contentType: "image/gif", family: "image" },
  ".webp": { contentType: "image/webp", family: "image" },
  ".bmp": { contentType: "image/bmp", family: "image" },
  ".tif": { contentType: "image/tiff", family: "image" },
  ".tiff": { contentType: "image/tiff", family: "image" },
  ".avif": { contentType: "image/avif", family: "image" },
  ".heic": { contentType: "image/heic", family: "heif" },
  ".heif": { contentType: "image/heif", family: "heif" },
};

export function registerAttachmentRoutes(
  app: PantryFastifyInstance,
  auth: PantryAuth,
  persistence: Persistence,
  settings: SettingsStore,
  storageDirectory: string,
): void {
  if (!app.hasContentTypeParser("application/octet-stream")) {
    app.addContentTypeParser(
      "application/octet-stream",
      { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES },
      (_request, body, done) => done(null, body),
    );
  }
  const attachments = persistence.attachmentRepository;
  const authenticate = authenticatedPreHandler(auth, persistence, settings);
  const readPeople = accessPreHandler(auth, persistence, settings, [
    "readContent",
    "manageOperations",
    "manageFundraising",
  ]);
  const readVisits = accessPreHandler(auth, persistence, settings, "readContent");

  app.get(
    "/attachment-tags",
    {
      schema: {
        tags: ["attachments"],
        response: { 200: z.array(z.string()) },
      },
      preHandler: authenticate,
    },
    async () => (await settings.readAttachmentConfiguration()).tags,
  );

  for (const [entityType, entityPath, preHandler] of [
    ["person", "people", readPeople],
    ["visit", "visits", readVisits],
  ] as const) {
    app.get(
      `/${entityPath}/:entityId/attachments`,
      {
        schema: {
          tags: ["attachments"],
          params: entityParamsSchema,
          response: { 200: z.array(attachmentSchema), 404: problemDetailsSchema },
        },
        preHandler,
      },
      async (request, reply) => {
        const actor = request.pantryAuthContext;
        if (!actor) {
          return sendProblem(reply, 401, "Sign-in is required.");
        }
        if (!(await entityExists(persistence, entityType, request.params.entityId, actor.access))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        const rows = await attachments.listByEntity(entityType, request.params.entityId);
        return rows.map((row) => serializeAttachment(row, entityType, actor.user.id, actor.roles));
      },
    );

    app.post(
      `/${entityPath}/:entityId/attachments`,
      {
        schema: {
          tags: ["attachments"],
          params: entityParamsSchema,
          headers: uploadHeadersSchema,
          response: {
            201: attachmentSchema,
            400: problemDetailsSchema,
            409: problemDetailsSchema,
            404: problemDetailsSchema,
            413: problemDetailsSchema,
            415: problemDetailsSchema,
          },
        },
        bodyLimit: MAX_UPLOAD_BYTES,
        preHandler,
      },
      async (request, reply) => {
        const actor = request.pantryAuthContext;
        if (!actor) {
          return sendProblem(reply, 401, "Sign-in is required.");
        }
        if (!(await entityExists(persistence, entityType, request.params.entityId, actor.access))) {
          return sendProblem(reply, 404, `The requested ${entityType} was not found.`);
        }
        if (!Buffer.isBuffer(request.body) || request.body.length === 0) {
          return sendProblem(reply, 400, "Choose a file before uploading.");
        }
        if (request.body.length > MAX_UPLOAD_BYTES) {
          return sendProblem(reply, 413, "Attachments must be 20 MB or smaller.");
        }
        const headers = uploadHeadersSchema.parse(request.headers);
        let decodedName: string;
        let description: string;
        let encodedTags: string;
        try {
          decodedName = decodeURIComponent(headers["x-attachment-filename"]);
          description = decodeURIComponent(headers["x-attachment-description"]);
          encodedTags = decodeURIComponent(headers["x-attachment-tags"]);
        } catch {
          return sendProblem(reply, 400, "Attachment details are not valid text.");
        }
        const originalName = basename(decodedName).replaceAll("\\", "").trim();
        if (description.length > 2000) {
          return sendProblem(
            reply,
            400,
            "Attachment descriptions must be 2,000 characters or fewer.",
          );
        }
        const extension = extname(originalName).toLowerCase();
        const fileType = acceptedTypes[extension];
        if (
          !originalName ||
          originalName.length > 255 ||
          !fileType ||
          !matchesFileSignature(request.body, fileType.family)
        ) {
          return sendProblem(
            reply,
            415,
            "Choose a PDF, Word document, spreadsheet, or image file.",
          );
        }
        let tags: string[];
        try {
          tags = z.array(z.string().trim().min(1).max(40)).max(20).parse(JSON.parse(encodedTags));
        } catch {
          return sendProblem(reply, 400, "Attachment tags are invalid.");
        }
        const configuredTags = (await settings.readAttachmentConfiguration()).tags;
        if (tags.some((tag) => !configuredTags.includes(tag))) {
          return sendProblem(reply, 400, "Choose tags from the configured attachment options.");
        }
        const contentHash = getContentHash(request.body);
        const existingRows = await attachments.listByEntity(entityType, request.params.entityId);
        for (const existing of existingRows) {
          let existingHash = existing.contentHash;
          if (!existingHash) {
            let existingContents: Buffer;
            try {
              existingContents = await readFile(join(storageDirectory, existing.storageName));
            } catch (error) {
              if (isMissingFile(error)) {
                continue;
              }
              throw error;
            }
            existingHash = getContentHash(existingContents);
            if (existingHash === contentHash) {
              return sendProblem(reply, 409, "This file is already attached to this record.");
            }
            try {
              await attachments.updateContentHash(existing.id, existingHash);
            } catch (error) {
              if (!isContentHashConflict(error)) {
                throw error;
              }
            }
          }
          if (existingHash === contentHash) {
            return sendProblem(reply, 409, "This file is already attached to this record.");
          }
        }
        const id = randomUUID();
        const storageName = `${id}${extension}`;
        await mkdir(storageDirectory, { recursive: true, mode: 0o700 });
        await writeFile(join(storageDirectory, storageName), request.body, {
          flag: "wx",
          mode: 0o600,
        });
        try {
          const now = new Date().toISOString();
          const row = await attachments.create({
            id,
            originalName,
            storageName,
            contentType: fileType.contentType,
            sizeBytes: request.body.length,
            contentHash,
            description: description.trim(),
            tags,
            personId: entityType === "person" ? request.params.entityId : null,
            visitId: entityType === "visit" ? request.params.entityId : null,
            createdBy: actor.user.id,
            createdAt: now,
            updatedBy: actor.user.id,
            updatedAt: now,
          });
          return reply
            .code(201)
            .send(serializeAttachment(row, entityType, actor.user.id, actor.roles));
        } catch (error) {
          await rm(join(storageDirectory, storageName), { force: true });
          if (isContentHashConflict(error)) {
            return sendProblem(reply, 409, "This file is already attached to this record.");
          }
          throw error;
        }
      },
    );
  }

  app.get(
    "/attachments/:attachmentId/download",
    { schema: { tags: ["attachments"], params: attachmentParamsSchema }, preHandler: authenticate },
    async (request, reply) => {
      const row = await attachments.getById(request.params.attachmentId);
      if (!row) {
        return sendProblem(reply, 404, "The requested attachment was not found.");
      }
      const entityType = row.personId ? "person" : "visit";
      const actor = request.pantryAuthContext;
      if (!actor) {
        return sendProblem(reply, 401, "Sign-in is required.");
      }
      const entityId = row.personId ?? row.visitId;
      if (
        !entityId ||
        !hasResourceAccess(actor.access, entityType, "GET") ||
        !(await entityExists(persistence, entityType, entityId, actor.access))
      ) {
        return sendProblem(reply, 404, "The requested attachment was not found.");
      }
      let contents: Buffer;
      try {
        contents = await readFile(join(storageDirectory, row.storageName));
      } catch {
        return sendProblem(reply, 404, "The attachment file is unavailable.");
      }
      return reply
        .type(row.contentType)
        .header(
          "content-disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(row.originalName)}`,
        )
        .header("x-content-type-options", "nosniff")
        .send(contents);
    },
  );

  app.patch(
    "/attachments/:attachmentId",
    {
      schema: {
        tags: ["attachments"],
        params: attachmentParamsSchema,
        body: attachmentUpdateSchema,
        response: {
          200: attachmentSchema,
          400: problemDetailsSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const current = await attachments.getById(request.params.attachmentId);
      if (!current) {
        return sendProblem(reply, 404, "The requested attachment was not found.");
      }
      const entityType = current.personId ? "person" : "visit";
      const actor = request.pantryAuthContext;
      if (!actor) {
        return sendProblem(reply, 401, "Sign-in is required.");
      }
      if (!(await canModifyAttachment(persistence, actor, current, entityType))) {
        return sendProblem(
          reply,
          403,
          "Only the attachment author or an administrator can edit this attachment.",
        );
      }
      const tags = request.body.tags;
      const configuredTags = (await settings.readAttachmentConfiguration()).tags;
      if (tags.some((tag) => !configuredTags.includes(tag) && !current.tags.includes(tag))) {
        return sendProblem(reply, 400, "Choose tags from the configured attachment options.");
      }
      const row = await attachments.updateMetadata(request.params.attachmentId, {
        description: request.body.description,
        tags,
        updatedBy: actor.user.id,
        updatedAt: new Date().toISOString(),
      });
      return serializeAttachment(row, entityType, actor.user.id, actor.roles);
    },
  );

  app.delete(
    "/attachments/:attachmentId",
    {
      schema: {
        tags: ["attachments"],
        params: attachmentParamsSchema,
        response: {
          204: z.null(),
          401: problemDetailsSchema,
          403: problemDetailsSchema,
          404: problemDetailsSchema,
        },
      },
      preHandler: authenticate,
    },
    async (request, reply) => {
      const current = await attachments.getById(request.params.attachmentId);
      if (!current) {
        return sendProblem(reply, 404, "The requested attachment was not found.");
      }
      const entityType = current.personId ? "person" : "visit";
      const actor = request.pantryAuthContext;
      if (!actor) {
        return sendProblem(reply, 401, "Sign-in is required.");
      }
      if (!(await canModifyAttachment(persistence, actor, current, entityType))) {
        return sendProblem(
          reply,
          403,
          "Only the attachment author or an administrator can delete this attachment.",
        );
      }
      await attachments.delete(current.id);
      await rm(join(storageDirectory, current.storageName), { force: true });
      return reply.code(204).send(null);
    },
  );
}

async function entityExists(
  persistence: Persistence,
  entityType: AttachmentEntityType,
  entityId: string,
  access: AuthenticatedContext["access"],
): Promise<boolean> {
  if (entityType === "person") {
    const visibleRoles = access.includes("manageOperations")
      ? null
      : [
          ...(access.includes("readContent") ? (["client"] as const) : []),
          ...(access.includes("manageFundraising") ? (["donor"] as const) : []),
        ];
    return Boolean(await persistence.peopleRepository.getById(entityId, visibleRoles));
  }
  return (await persistence.visitRepository.loadRows([entityId])).length > 0;
}

async function canModifyAttachment(
  persistence: Persistence,
  actor: AuthenticatedContext,
  attachment: AttachmentRow,
  entityType: AttachmentEntityType,
) {
  const entityId = entityType === "person" ? attachment.personId : attachment.visitId;
  return (
    entityId !== null &&
    (actor.roles.includes("admin") || attachment.createdBy === actor.user.id) &&
    hasResourceAccess(actor.access, entityType, "GET") &&
    (await entityExists(persistence, entityType, entityId, actor.access))
  );
}

function serializeAttachment(
  row: AttachmentRow,
  entityType: AttachmentEntityType,
  actorId: string,
  roles: string[],
) {
  const entityId = entityType === "person" ? row.personId : row.visitId;
  if (!entityId) {
    throw new Error("An attachment must belong to a person or visit.");
  }
  return attachmentSchema.parse({
    id: row.id,
    originalName: row.originalName,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
    description: row.description,
    tags: row.tags,
    entityType,
    entityId,
    createdBy: row.createdBy,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedBy: row.updatedBy,
    updatedAt: new Date(row.updatedAt).toISOString(),
    canModify: roles.includes("admin") || row.createdBy === actorId,
  });
}

function matchesFileSignature(
  contents: Buffer,
  family: "pdf" | "word" | "sheet" | "image" | "rtf" | "text" | "heif",
) {
  if (family === "pdf") {
    return contents.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (family === "text") {
    // Text formats have no reliable magic bytes; their allowlisted extension is the discriminator.
    return true;
  }
  if (family === "rtf") {
    return contents.subarray(0, 5).toString("ascii") === "{\\rtf";
  }
  if (family === "word" || family === "sheet") {
    return (
      contents.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) ||
      (contents[0] === 0x50 && contents[1] === 0x4b && contents[2] === 0x03 && contents[3] === 0x04)
    );
  }
  if (family === "heif") {
    return hasFtypBrand(contents, [
      "mif1",
      "msf1",
      "heic",
      "heix",
      "hevc",
      "hevx",
      "heim",
      "heis",
      "hevm",
      "hevs",
    ]);
  }
  return (
    contents.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    contents.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    contents.subarray(0, 6).toString("ascii").startsWith("GIF8") ||
    (contents.subarray(0, 4).toString("ascii") === "RIFF" &&
      contents.subarray(8, 12).toString("ascii") === "WEBP") ||
    contents.subarray(0, 2).toString("ascii") === "BM" ||
    contents.subarray(0, 4).toString("ascii") === "II*\0" ||
    contents.subarray(0, 4).toString("ascii") === "MM\0*" ||
    hasFtypBrand(contents, ["avif", "avis"])
  );
}

function hasFtypBrand(contents: Buffer, acceptedBrands: string[]): boolean {
  if (contents.length < 16 || contents.subarray(4, 8).toString("ascii") !== "ftyp") {
    return false;
  }
  const brands = [contents.subarray(8, 12).toString("ascii")];
  for (let offset = 16; offset + 4 <= contents.length; offset += 4) {
    brands.push(contents.subarray(offset, offset + 4).toString("ascii"));
  }
  return brands.some((brand) => acceptedBrands.includes(brand));
}
