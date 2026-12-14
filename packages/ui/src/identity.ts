import { useQuery } from "@tanstack/preact-query";
import {
  ApiResponseError,
  createPantryApiClient,
  unwrapApiResponse,
} from "@thecaringplace/open-pantry-api-client";
import type { Session } from "@thecaringplace/open-pantry-contracts";

export interface IdentityState {
  session: Session | null;
  error: Error | null;
  refresh: () => void;
}

const api = createPantryApiClient();

export function useIdentity(): IdentityState {
  const sessionQuery = useQuery({
    queryKey: ["identity"],
    queryFn: async (): Promise<Session> => {
      try {
        return await api.GET("/api/me").then(unwrapApiResponse);
      } catch (cause) {
        if (cause instanceof ApiResponseError) {
          throw cause;
        }
        throw new Error("The shared API is unavailable. Try again later.", { cause });
      }
    },
  });

  return {
    session: sessionQuery.data ?? null,
    error: sessionQuery.error,
    refresh: () => {
      void sessionQuery.refetch();
    },
  };
}
