import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "vitest";
import { TrackerFormsStore } from "../dist/forms-store.js";

describe("TrackerFormsStore", () => {
  it("uses defaults when configuration is absent and returns cloned values", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tracker-forms-"));

    try {
      const store = new TrackerFormsStore(directory);
      const first = await store.read();
      const originalLength = first.forms.visit.fields.length;
      first.forms.visit.fields.length = 0;

      const second = await store.read();
      assert.equal(second.forms.visit.fields.length, originalLength);
      assert.ok(originalLength > 0);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("reloads changed form configuration and rejects invalid JSON", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tracker-forms-"));

    try {
      const path = join(directory, "forms.json");
      const store = new TrackerFormsStore(directory);
      const writeConfiguration = (label: string) =>
        writeFile(
          path,
          JSON.stringify({
            forms: [
              {
                entityType: "visit",
                overrides: [],
                customFields: [{ key: "kiosk_note", label, fieldType: "text", options: [] }],
              },
            ],
          }),
        );

      await writeConfiguration("Kiosk note");
      const first = await store.read();
      const customField = first.forms.visit.fields.find(({ key }) => key === "kiosk_note");
      assert.equal(customField?.label, "Kiosk note");

      await writeConfiguration("Updated kiosk note");
      const updated = await store.read();
      const updatedField = updated.forms.visit.fields.find(({ key }) => key === "kiosk_note");
      assert.equal(updatedField?.label, "Updated kiosk note");

      await writeFile(path, "not valid JSON");
      await assert.rejects(() => store.read(), SyntaxError);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
