import type { ComponentChildren } from "preact";
import { createContext } from "preact";
import { useCallback, useContext, useEffect } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import { defaultBranding, type Branding } from "@thecaringplace/open-pantry-contracts";
import { pantryApiClient, unwrapApiResponse } from "@thecaringplace/open-pantry-api-client";

interface BrandingContextValue {
  branding: Branding;
  refresh: () => Promise<void>;
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: defaultBranding,
  refresh: async () => undefined,
});

export function BrandingProvider({
  appTitle,
  children,
  loadBranding = getPortalBranding,
}: {
  appTitle: string;
  children: ComponentChildren;
  loadBranding?: () => Promise<Branding>;
}) {
  const brandingQuery = useQuery({
    queryKey: ["branding"],
    queryFn: loadBranding,
  });
  const branding = brandingQuery.data ?? defaultBranding;
  const refetchBranding = brandingQuery.refetch;
  const refresh = useCallback(async () => {
    await refetchBranding();
  }, [refetchBranding]);

  useEffect(() => {
    document.documentElement.style.setProperty("--brand-primary", branding.primaryColor);
    document.documentElement.style.setProperty("--brand-secondary", branding.secondaryColor);
  }, [branding.primaryColor, branding.secondaryColor]);

  useEffect(() => {
    document.title = `${appTitle} · ${branding.pantryName}`;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", branding.primaryColor);
  }, [appTitle, branding.pantryName, branding.primaryColor]);

  return (
    <BrandingContext.Provider value={{ branding, refresh }}>{children}</BrandingContext.Provider>
  );
}

function getPortalBranding(): Promise<Branding> {
  return pantryApiClient.GET("/api/branding").then(unwrapApiResponse);
}

export function useBranding(): BrandingContextValue {
  return useContext(BrandingContext);
}

export function BrandLockup({
  className = "",
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { branding } = useBranding();
  const logoSize = compact ? "h-9 w-9" : "h-12 w-12";

  return (
    <div class={`flex min-w-0 items-center gap-3 ${className}`}>
      {branding.logoUrl && (
        <img alt="" class={`${logoSize} shrink-0 rounded object-contain`} src={branding.logoUrl} />
      )}
      <span class="truncate font-bold text-brand-primary">{branding.pantryName}</span>
    </div>
  );
}
