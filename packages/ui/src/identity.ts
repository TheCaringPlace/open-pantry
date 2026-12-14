import { useQuery } from "@tanstack/preact-query";
import { createPantryApiClient } from "@thecaringplace/open-pantry-api-client";
import type { Session } from "@thecaringplace/open-pantry-contracts";

export interface IdentityState {
  session: Session | null;
  error: string | null;
  refresh: () => void;
}

const api = createPantryApiClient();

export function useIdentity(): IdentityState {
  const sessionQuery = useQuery({
    queryKey: ["identity"],
    queryFn: async (): Promise<Session> => {
      try {
        const { data, error } = await api.GET("/api/me");
        if (error) {
          throw new Error("Sign-in status is temporarily unavailable.");
        }
        return data;
      } catch (cause) {
        if (
          cause instanceof Error &&
          cause.message === "Sign-in status is temporarily unavailable."
        ) {
          throw cause;
        }
        throw new Error("The shared API is unavailable. Try again later.", { cause });
      }
    },
  });

  return {
    session: sessionQuery.data ?? null,
    error: sessionQuery.error instanceof Error ? sessionQuery.error.message : null,
    refresh: () => {
      void sessionQuery.refetch();
    },
  };
}
