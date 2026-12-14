import { CircleCheck } from "lucide-preact";
import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useState } from "preact/hooks";

const ToastContext = createContext<((message: string) => void) | null>(null);

export function ToastProvider({ children }: { children: ComponentChildren }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const showToast = useCallback((message: string) => {
    setToast((current) => ({ id: (current?.id ?? 0) + 1, message }));
  }, []);

  useEffect(() => {
    if (!toast) {
      return undefined;
    }
    const timeout = window.setTimeout(() => {
      setToast((current) => (current === toast ? null : current));
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <output
        aria-live="polite"
        aria-atomic="true"
        class={toast ? "pointer-events-none fixed inset-x-4 bottom-4 z-50 sm:left-auto" : "sr-only"}
      >
        {toast && (
          <span
            class="flex max-w-sm items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 shadow-lg"
            key={toast.id}
          >
            <CircleCheck aria-hidden="true" class="shrink-0" size={18} />
            {toast.message}
          </span>
        )}
      </output>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const showToast = useContext(ToastContext);
  if (!showToast) {
    throw new Error("useToast must be used within ToastProvider.");
  }
  return showToast;
}
