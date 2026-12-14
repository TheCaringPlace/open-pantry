import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import { QueryClient, QueryClientProvider } from "@tanstack/preact-query";

const queryClientOptions = {
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: true,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
};

export function PantryQueryProvider({
  children,
  cacheScope,
}: {
  children: ComponentChildren;
  cacheScope: string;
}) {
  return <ScopedQueryProvider key={cacheScope}>{children}</ScopedQueryProvider>;
}

function ScopedQueryProvider({ children }: { children: ComponentChildren }) {
  const [queryClient] = useState(() => new QueryClient(queryClientOptions));

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

export function getQueryErrorMessage(
  error: unknown,
  isError: boolean,
  fallback: string,
): string | null {
  if (!isError) {
    return null;
  }
  return error instanceof Error ? error.message : fallback;
}
