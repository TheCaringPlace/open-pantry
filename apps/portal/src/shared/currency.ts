import type { IncomeBandSettings } from "@thecaringplace/open-pantry-contracts";

export type CurrencyCode = IncomeBandSettings["currency"];

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

export function currencySymbol(currency: CurrencyCode): string {
  return (
    new Intl.NumberFormat("en-US", { style: "currency", currency })
      .formatToParts(0)
      .find((part) => part.type === "currency")?.value ?? currency
  );
}
