import { CalendarDays } from "lucide-preact";
import { RequiredIndicator } from "./primitives.js";

export function BirthdayField({
  value,
  onChange,
  required = true,
}: {
  value: string;
  onChange: (birthday: string) => void;
  required?: boolean;
}) {
  const [month, day] = value.split("-");
  const maximumDay = month ? new Date(2000, Number(month), 0).getDate() : 31;

  return (
    <label class="block space-y-2 font-semibold text-slate-800">
      <span class="flex items-center gap-2">
        <CalendarDays aria-hidden="true" size={16} />
        Birthday
        {required && <RequiredIndicator />}
      </span>
      <span class="grid grid-cols-2 gap-3">
        <select
          aria-label="Birthday month"
          class="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          onChange={(event) =>
            onChange(event.currentTarget.value ? `${event.currentTarget.value}-` : "")
          }
          required={required}
          value={month ?? ""}
        >
          <option value="">Month</option>
          {months.map((name, index) => (
            <option key={name} value={String(index + 1).padStart(2, "0")}>
              {name}
            </option>
          ))}
        </select>
        <select
          aria-label="Birthday day"
          class="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-normal focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          disabled={!month}
          onChange={(event) => onChange(month ? `${month}-${event.currentTarget.value}` : "")}
          required={required}
          value={day ?? ""}
        >
          <option value="">Day</option>
          {Array.from({ length: maximumDay }, (_, index) => String(index + 1).padStart(2, "0")).map(
            (number) => (
              <option key={number} value={number}>
                {Number(number)}
              </option>
            ),
          )}
        </select>
      </span>
    </label>
  );
}

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
