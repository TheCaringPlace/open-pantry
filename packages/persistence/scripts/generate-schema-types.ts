import { writeFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { connectTestDatabase } from "../test/support/database.js";
import { generateSchemaTypes } from "../test/support/schema-types.js";

const database = new PGlite();
const { persistence, close } = await connectTestDatabase(database);
try {
  await persistence.migrate();
  await writeFile(
    new URL("../src/generated-schema.ts", import.meta.url),
    await generateSchemaTypes(database),
  );
} finally {
  await close();
}
