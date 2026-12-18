import type { ComponentChildren } from "preact";
import type { StockStatus } from "@thecaringplace/open-pantry-contracts";
import { Button } from "@thecaringplace/open-pantry-ui";
import { Minus, Plus } from "lucide-preact";

export const stockStatusLabels: Record<StockStatus, string> = {
  available: "Available",
  low_stock: "Low stock",
  on_hand: "On hand",
  unavailable: "Unavailable",
};

export const orderInputClass =
  "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-slate-900 disabled:bg-slate-100 disabled:text-slate-600";

export function OrderQuantity({
  label,
  value,
  min = 0,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (quantity: number) => void;
}) {
  return (
    <div class="inline-flex shrink-0 items-center rounded-lg border border-slate-300 bg-white">
      <Button
        type="button"
        variant="quiet"
        size="icon"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden="true" size={16} />
      </Button>
      <select
        aria-label={label}
        class="w-12 cursor-pointer appearance-none border-x border-slate-300 bg-white bg-none! px-0! text-center tabular-nums text-slate-900 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-brand-primary disabled:cursor-default disabled:bg-slate-100"
        value={value.toString()}
        disabled={value === min && max === min}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      >
        {Array.from({ length: max - min + 1 }, (_, index) => {
          const quantity = min + index;
          return (
            <option key={quantity} value={quantity}>
              {quantity}
            </option>
          );
        })}
        {value > max && <option value={value}>{value}</option>}
      </select>
      <Button
        type="button"
        variant="quiet"
        size="icon"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden="true" size={16} />
      </Button>
    </div>
  );
}

export function OrderField({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ComponentChildren;
  className?: string;
}) {
  return (
    <label class={`block space-y-1 text-sm font-medium ${className}`}>
      <span class="block">{label}</span>
      {children}
    </label>
  );
}

export function OrderLocationField({
  locations,
  value,
  onChange,
  label = "Location",
  placeholder = "Select a location",
}: {
  locations: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
  label?: string;
  placeholder?: string;
}) {
  return (
    <OrderField label={label}>
      <select
        class={orderInputClass}
        required
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      >
        <option value="">{placeholder}</option>
        {locations.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </OrderField>
  );
}
