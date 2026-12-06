import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  formsConfigurationSchema,
  resolveForms,
  type FormsResponse,
} from "@thecaringplace/open-pantry-contracts";

interface CachedForms {
  signature: string | null;
  value: FormsResponse;
}

export class TrackerFormsStore {
  private cached: CachedForms | undefined;

  constructor(private readonly directory: string) {}

  async read(): Promise<FormsResponse> {
    const path = join(this.directory, "forms.json");
    let signature: string;

    try {
      const metadata = await stat(path, { bigint: true });
      signature = `${metadata.dev}:${metadata.ino}:${metadata.size}:${metadata.mtimeNs}`;
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      return this.cacheDefault();
    }

    if (this.cached?.signature === signature) {
      return structuredClone(this.cached.value);
    }

    try {
      const configuration = formsConfigurationSchema.parse(
        JSON.parse(await readFile(path, "utf8")),
      );
      const value = resolveForms(configuration);
      this.cached = { signature, value };
      return structuredClone(value);
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      return this.cacheDefault();
    }
  }

  private cacheDefault(): FormsResponse {
    const value = resolveForms({ forms: [] });
    this.cached = { signature: null, value };
    return structuredClone(value);
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
