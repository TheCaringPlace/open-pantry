import { Button, Notice } from "@thecaringplace/open-pantry-ui";

export function PagedDataError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <Notice role="alert" tone="warning">
      <div class="flex flex-1 flex-wrap items-center justify-between gap-3">
        <p>{error}</p>
        <Button onClick={onRetry} type="button" variant="secondary">
          Try again
        </Button>
      </div>
    </Notice>
  );
}
