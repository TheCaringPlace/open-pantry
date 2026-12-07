import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "@fastify/type-provider-zod";
import Fastify from "fastify";
import { Kysely } from "kysely";
import { PGliteDialect } from "kysely-pglite-dialect";
import type { PersistenceDatabase } from "@thecaringplace/open-pantry-persistence";
import { applicationSchemaSql } from "@thecaringplace/open-pantry-persistence";
import type { PantryFastifyInstance } from "@thecaringplace/open-pantry-api-common/http/fastify.js";
import type { PantryAuth } from "@thecaringplace/open-pantry-portal-api/auth/auth.js";
import { registerAttachmentRoutes } from "@thecaringplace/open-pantry-portal-api/attachments/routes.js";
import { SettingsStore } from "@thecaringplace/open-pantry-portal-api/settings/settings-store.js";
import { connectTestPersistence } from "./support/persistence.js";

describe("attachments API", () => {
  let database: PGlite;
  let db: Kysely<PersistenceDatabase>;
  let app: PantryFastifyInstance;
  let settingsDirectory: string;
  let storageDirectory: string;
  let actorId = "reader-1";
  let actorRole = "reader";
  let closePersistence: (() => Promise<void>) | undefined;

  beforeAll(async () => {
    database = new PGlite();
    db = new Kysely<PersistenceDatabase>({ dialect: new PGliteDialect(database) });
    await database.exec(applicationSchemaSql);
    await db
      .insertInto("people")
      .values({ id: "person-1", roles: ["client"] })
      .execute();
    await db
      .insertInto("visits")
      .values({
        id: "visit-1",
        occurredAt: "2026-12-01T10:00:00.000Z",
        performedByVolunteerId: null,
        status: "completed",
        legacyId: "",
        clientId: "person-1",
        administrations: [],
      })
      .execute();

    const fakeAuth = {
      api: {
        getSession: async () => ({
          user: { id: actorId, name: actorId, email: `${actorId}@example.test` },
        }),
      },
    };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const auth = fakeAuth as unknown as PantryAuth;
    const connected = await connectTestPersistence(database, async () => ({
      role: actorRole,
      colorMode: "system",
      emailVerified: true,
      status: "active",
    }));
    const { persistence } = connected;
    closePersistence = connected.close;
    settingsDirectory = await mkdtemp(join(tmpdir(), "pantry-attachments-settings-test-"));
    storageDirectory = await mkdtemp(join(tmpdir(), "pantry-attachments-storage-test-"));
    const settings = new SettingsStore(settingsDirectory);
    await settings.initialize();
    await settings.writeRoleAccess({
      roles: [
        { id: "reader", label: "Reader", permissions: ["readContent"] },
        { id: "no_access", label: "No access", permissions: [] },
      ],
    });

    app = Fastify({ logger: false }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerAttachmentRoutes(app, auth, persistence, settings, storageDirectory);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await closePersistence?.();
    await db.destroy();
    if (settingsDirectory) {
      await rm(settingsDirectory, { recursive: true, force: true });
    }
    if (storageDirectory) {
      await rm(storageDirectory, { recursive: true, force: true });
    }
  });

  it("uploads, lists, and downloads files on people and visits", async () => {
    actorId = "reader-1";
    actorRole = "reader";
    const tagOptions = await app.inject("/attachment-tags");
    assert.equal(tagOptions.statusCode, 200, tagOptions.body);
    assert.deepEqual(tagOptions.json(), ["Benefits", "Identity", "Medical", "Other"]);

    const file = Buffer.from("%PDF-1.7\nAttachment test\n");
    const upload = await app.inject({
      method: "POST",
      url: "/people/person-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": encodeURIComponent("Benefit résumé.pdf"),
        "x-attachment-description": encodeURIComponent("Enrollment paperwork"),
        "x-attachment-tags": encodeURIComponent(JSON.stringify(["Benefits"])),
      },
      payload: file,
    });
    assert.equal(upload.statusCode, 201, upload.body);
    assert.equal(upload.json().originalName, "Benefit résumé.pdf");
    assert.equal(upload.json().description, "Enrollment paperwork");
    assert.deepEqual(upload.json().tags, ["Benefits"]);
    assert.equal(upload.json().entityType, "person");
    assert.equal(upload.json().canModify, true);

    const listed = await app.inject("/people/person-1/attachments");
    assert.equal(listed.statusCode, 200, listed.body);
    assert.equal(listed.json().length, 1);
    const download = await app.inject(`/attachments/${upload.json().id}/download`);
    assert.equal(download.statusCode, 200, download.body);
    assert.deepEqual(download.rawPayload, file);
    assert.equal(download.headers["x-content-type-options"], "nosniff");
    const metadata = await readFile(join(storageDirectory, `${upload.json().id}.pdf`));
    assert.deepEqual(metadata, file);
    await db
      .updateTable("attachments")
      .set({ contentHash: null })
      .where("id", "=", upload.json().id)
      .execute();

    const duplicateUpload = await app.inject({
      method: "POST",
      url: "/people/person-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": "renamed-benefits.pdf",
      },
      payload: file,
    });
    assert.equal(duplicateUpload.statusCode, 409, duplicateUpload.body);
    assert.match(duplicateUpload.json().detail, /already attached/);
    assert.equal((await app.inject("/people/person-1/attachments")).json().length, 1);

    const sameNameDifferentFile = await app.inject({
      method: "POST",
      url: "/people/person-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": encodeURIComponent("Benefit résumé.pdf"),
      },
      payload: Buffer.from("%PDF-1.7\nDifferent attachment\n"),
    });
    assert.equal(sameNameDifferentFile.statusCode, 201, sameNameDifferentFile.body);
    const backfilled = await db
      .selectFrom("attachments")
      .select("contentHash")
      .where("id", "=", upload.json().id)
      .executeTakeFirst();
    assert.ok(backfilled?.contentHash);

    const visitUpload = await app.inject({
      method: "POST",
      url: "/visits/visit-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": "visit.pdf",
      },
      payload: file,
    });
    assert.equal(visitUpload.statusCode, 201, visitUpload.body);
    assert.equal(visitUpload.json().description, "");
    assert.deepEqual(visitUpload.json().tags, []);
    assert.equal(visitUpload.json().entityType, "visit");
    assert.equal((await app.inject("/visits/visit-1/attachments")).json().length, 1);
  });

  it("accepts text documents, delimited files, and HEIF images", async () => {
    const heif = Buffer.alloc(24);
    heif.writeUInt32BE(24, 0);
    heif.write("ftyp", 4);
    heif.write("mif1", 8);
    heif.writeUInt32BE(0, 12);
    heif.write("heif", 16);
    const heic = Buffer.from(heif);
    heic.write("heic", 16);
    const supportedFiles = [
      ["notes.txt", Buffer.from("A plain text note."), "text/plain"],
      ["records.csv", Buffer.from("name,phone\nAlex,555-0100\n"), "text/csv"],
      ["records.tsv", Buffer.from("name\tphone\nAlex\t555-0100\n"), "text/tab-separated-values"],
      ["memo.rtf", Buffer.from("{\\rtf1\\ansi A formatted note.}"), "application/rtf"],
      ["photo.heic", heic, "image/heic"],
      ["photo.heif", heif, "image/heif"],
    ] as const;

    for (const [filename, contents, contentType] of supportedFiles) {
      const upload = await app.inject({
        method: "POST",
        url: "/people/person-1/attachments",
        headers: {
          "content-type": "application/octet-stream",
          "x-attachment-filename": filename,
        },
        payload: contents,
      });
      assert.equal(upload.statusCode, 201, `${filename}: ${upload.body}`);
      assert.equal(upload.json().contentType, contentType);
    }
  });

  it("rejects unsupported files and tags and protects metadata changes", async () => {
    const unsupported = await app.inject({
      method: "POST",
      url: "/people/person-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": "script.exe",
      },
      payload: Buffer.from("not a supported file"),
    });
    assert.equal(unsupported.statusCode, 415, unsupported.body);

    const invalidTag = await app.inject({
      method: "POST",
      url: "/people/person-1/attachments",
      headers: {
        "content-type": "application/octet-stream",
        "x-attachment-filename": "invalid-tag.pdf",
        "x-attachment-tags": encodeURIComponent(JSON.stringify(["Unconfigured"])),
      },
      payload: Buffer.from("%PDF-1.7\nAttachment test\n"),
    });
    assert.equal(invalidTag.statusCode, 400, invalidTag.body);

    const attachmentId = (await app.inject("/people/person-1/attachments")).json()[0].id;
    actorId = "another-reader";
    assert.equal(
      (
        await app.inject({
          method: "PATCH",
          url: `/attachments/${attachmentId}`,
          payload: { description: "Unauthorized", tags: [] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await app.inject({ method: "DELETE", url: `/attachments/${attachmentId}` })).statusCode,
      403,
    );

    actorId = "reader-1";
    const updated = await app.inject({
      method: "PATCH",
      url: `/attachments/${attachmentId}`,
      payload: { description: "Updated details", tags: ["Identity"] },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().description, "Updated details");
    assert.deepEqual(updated.json().tags, ["Identity"]);
  });
});
