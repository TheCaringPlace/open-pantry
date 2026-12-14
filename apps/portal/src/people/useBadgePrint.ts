import { useState } from "preact/hooks";
import { useMutation, useQueryClient } from "@tanstack/preact-query";
import type {
  VolunteerBadgeIssueResponse,
  VolunteerBadgeStatusResponse,
} from "@thecaringplace/open-pantry-contracts";

type BadgePrintOptions = {
  queryKey: readonly [string, string];
  status: VolunteerBadgeStatusResponse | null;
  issue: () => Promise<VolunteerBadgeIssueResponse>;
  reprint: () => Promise<VolunteerBadgeIssueResponse>;
  preview: BadgePreviewControls | undefined;
};

export type BadgePreviewControls = { visible: boolean; onReady: () => void };

export function useBadgePrint({ queryKey, status, issue, reprint, preview }: BadgePrintOptions) {
  const [preparedBadge, setPreparedBadge] = useState<
    (VolunteerBadgeIssueResponse & { personId: string }) | null
  >(null);
  const queryClient = useQueryClient();
  const personId = queryKey[1];
  const prepare = useMutation({
    mutationFn: async (action: "issue" | "reprint") => {
      const badge = await (action === "reprint" ? reprint() : issue());
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<VolunteerBadgeStatusResponse>(queryKey, {
        active: true,
        createdAt: badge.createdAt,
      });
      setPreparedBadge({ ...badge, personId });
      preview?.onReady();
    },
  });

  const token =
    preview?.visible !== false &&
    status?.active &&
    preparedBadge?.personId === personId &&
    preparedBadge.createdAt === status.createdAt
      ? preparedBadge.token
      : null;
  return { prepare, token, clearPreview: () => setPreparedBadge(null) };
}
