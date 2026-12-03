import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import {
  brandingSchema,
  defaultBranding,
  type Branding,
} from "@thecaringplace/open-pantry-contracts";

interface CachedBranding {
  signature: string | null;
  value: Branding;
}

export class TrackerBrandingStore {
  private cached: CachedBranding | undefined;

  constructor(private readonly directory: string) {}

  async read(): Promise<Branding> {
    const path = join(this.directory, "branding.json");
    let signature: string;

    try {
      const metadata = await stat(path, { bigint: true });
      signature = `${metadata.dev}:${metadata.ino}:${metadata.size}:${metadata.mtimeNs}`;
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      this.cached = { signature: null, value: defaultBranding };
      return structuredClone(defaultBranding);
    }

    if (this.cached?.signature === signature) {
      return structuredClone(this.cached.value);
    }

    try {
      const value = brandingSchema.parse(JSON.parse(await readFile(path, "utf8")));
      this.cached = { signature, value };
      return structuredClone(value);
    } catch (error) {
      if (!isMissingFile(error)) {
        throw error;
      }
      this.cached = { signature: null, value: defaultBranding };
      return structuredClone(defaultBranding);
    }
  }
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}
