import { ChevronLeft, ChevronRight } from "lucide-preact";
import { Button } from "@thecaringplace/open-pantry-ui";

export function PaginationControls({
  page,
  hasPrevious,
  hasNext,
  loading,
  onPrevious,
  onNext,
}: {
  page: number;
  hasPrevious: boolean;
  hasNext: boolean;
  loading: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const previousDisabled = loading || !hasPrevious;
  const nextDisabled = loading || !hasNext;

  return (
    <div class="flex justify-end">
      <div class="flex flex-wrap items-center gap-3 text-sm text-slate-600">
        <Button
          variant="secondary"
          size="icon"
          class={
            previousDisabled
              ? "border-slate-400 bg-slate-200 text-slate-600 disabled:hover:bg-slate-200"
              : "border-slate-500 bg-white text-slate-900"
          }
          style={previousDisabled ? { opacity: 1 } : undefined}
          disabled={previousDisabled}
          onClick={onPrevious}
          type="button"
          aria-label="Previous page"
        >
          <ChevronLeft aria-hidden="true" class="mr-1 inline-block align-[-3px]" size={16} />
        </Button>
        <span aria-live="polite">{loading ? "Loading…" : `Page ${page}`}</span>
        <Button
          variant="secondary"
          size="icon"
          class={
            nextDisabled
              ? "border-slate-400 bg-slate-200 text-slate-600 disabled:hover:bg-slate-200"
              : "border-slate-500 bg-white text-slate-900"
          }
          style={nextDisabled ? { opacity: 1 } : undefined}
          disabled={nextDisabled}
          onClick={onNext}
          type="button"
          aria-label="Next page"
        >
          <ChevronRight aria-hidden="true" class="ml-1 inline-block align-[-3px]" size={16} />
        </Button>
      </div>
    </div>
  );
}
