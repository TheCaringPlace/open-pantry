import type { IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";

export type CurrencyCode = NonNullable<IncomeBandSettings["currency"]>;

export function createCurrencyFormatter(
  currency: CurrencyCode,
  locale?: string,
  options: Omit<Intl.NumberFormatOptions, "currency" | "style"> = {},
): Intl.NumberFormat {
  return new Intl.NumberFormat(locale, { ...options, style: "currency", currency });
}

export function currencySymbol(currency: CurrencyCode): string {
  return (
    new Intl.NumberFormat(undefined, { style: "currency", currency })
      .formatToParts(0)
      .find((part) => part.type === "currency")?.value ?? currency
  );
}
