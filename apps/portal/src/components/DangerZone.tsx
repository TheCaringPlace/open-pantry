import { CircleAlert, Trash2 } from "lucide-preact";
import { Button } from "@thecaringplace/open-pantry-ui";

export function DangerZone({
  buttonLabel,
  className = "",
  description,
  disabled = false,
  onDelete,
}: {
  buttonLabel: string;
  className?: string;
  description?: string;
  disabled?: boolean;
  onDelete: () => void;
}) {
  return (
    <section
      aria-labelledby="danger-zone-heading"
      class={`space-y-3 rounded-xl border border-red-200 bg-white p-5 shadow-sm sm:p-7 ${className}`}
    >
      <h2 class="text-lg font-semibold text-red-900" id="danger-zone-heading">
        <CircleAlert aria-hidden="true" class="mr-2 inline-block align-[-3px]" size={19} />
        Danger zone
      </h2>
      {description && <p class="text-sm text-slate-600">{description}</p>}
      <p class="text-sm text-slate-600">This action cannot be undone.</p>
      <Button variant="danger" disabled={disabled} onClick={onDelete} type="button">
        <Trash2 aria-hidden="true" class="mr-2 inline-block align-[-3px]" size={16} />
        {buttonLabel}
      </Button>
    </section>
  );
}
