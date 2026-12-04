import { useEffect } from "preact/hooks";
import {
  recentItemReferenceSchema,
  type RecentItemReference,
} from "@thecaringplace/open-pantry-contracts";
import { recordRecentItem } from "./recent-items-api.js";

export function useRecentItem(item: RecentItemReference | null): void {
  const serializedItem = item ? JSON.stringify(item) : null;

  useEffect(() => {
    if (!serializedItem) {
      return;
    }
    let value: unknown;
    try {
      value = JSON.parse(serializedItem);
    } catch {
      return;
    }
    const parsed = recentItemReferenceSchema.safeParse(value);
    if (parsed.success) {
      void recordRecentItem(parsed.data).catch(() => undefined);
    }
  }, [serializedItem]);
}
