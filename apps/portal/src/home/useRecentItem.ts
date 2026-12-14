import { useEffect } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import {
  recentItemReferenceSchema,
  type RecentItemReference,
} from "@thecaringplace/open-pantry-contracts";
import { recordRecentItem } from "./recent-items-api.js";

export function useRecentItem(item: RecentItemReference | null): void {
  const serializedItem = item ? JSON.stringify(item) : null;
  const queryClient = useQueryClient();
  const recordRecentItemMutation = useMutation({
    mutationFn: recordRecentItem,
    onSuccess: async () => queryClient.invalidateQueries({ queryKey: ["recent-items"] }),
  });
  const recordItem = recordRecentItemMutation.mutate;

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
      recordItem(parsed.data);
    }
  }, [recordItem, serializedItem]);
}
