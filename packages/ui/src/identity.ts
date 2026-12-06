import { useEffect, useState } from "preact/hooks";
import { createPantryApiClient } from "@thecaringplace/open-pantry-api-client";
import type { Session } from "@thecaringplace/open-pantry-contracts";

export interface IdentityState {
  session: Session | null;
  error: string | null;
  refresh: () => void;
}

const api = createPantryApiClient();

export function useIdentity(): IdentityState {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    const request = { active: true };
    const loadSession = async () => {
      try {
        const { data, error: responseError } = await api.GET("/api/me");
        if (!request.active) {
          return;
        }
        if (responseError) {
          setError("Sign-in status is temporarily unavailable.");
        } else {
          setSession(data);
          setError(null);
        }
      } catch {
        if (request.active) {
          setError("The shared API is unavailable. Try again later.");
        }
      }
    };
    void loadSession();
    return () => {
      request.active = false;
    };
  }, [refreshVersion]);

  return { session, error, refresh: () => setRefreshVersion((version) => version + 1) };
}
