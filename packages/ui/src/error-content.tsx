import { ApiResponseError } from "@thecaringplace/open-pantry-api-client";

export function ErrorContent({ error }: { error: string | Error | null | undefined }) {
  if (!(error instanceof ApiResponseError)) {
    return <>{error instanceof Error ? error.message : error}</>;
  }

  const summary = error.problem?.title ?? error.message;
  const detail = error.message !== summary ? error.message : null;
  const issues = error.problem?.errors ?? [];

  return (
    <div class="min-w-0 space-y-1 break-words">
      {detail || issues.length > 0 ? (
        <details open>
          <summary class="w-fit cursor-pointer font-semibold">{summary}</summary>
          {detail && <p class="mt-1">{detail}</p>}
          {issues.length > 0 && (
            <ul class="mt-1 list-disc space-y-1 pl-5">
              {issues.map(({ field, message }, index) => (
                <li key={`${field}-${index}`}>
                  <strong>{field}:</strong> {message}
                </li>
              ))}
            </ul>
          )}
        </details>
      ) : (
        <p class="font-semibold">{summary}</p>
      )}
      {error.requestId && (
        <p class="text-sm">
          Request ID: <code class="break-all">{error.requestId}</code>
        </p>
      )}
    </div>
  );
}
