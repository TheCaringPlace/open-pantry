import { Component, type ComponentChildren, type ComponentType } from "preact";
import { lazy, Suspense } from "preact/compat";
import { Button } from "@thecaringplace/open-pantry-ui";

type LazyPageModule<Props extends object> = {
  default: ComponentType<Props>;
};

export function lazyPage<Props extends object>(
  load: () => Promise<LazyPageModule<Props>>,
): ComponentType<Props> {
  const LazyComponent = lazy(load);

  return function LazyPage(props: Props) {
    return (
      <PageErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          <LazyComponent {...props} />
        </Suspense>
      </PageErrorBoundary>
    );
  };
}

class PageErrorBoundary extends Component<{ children: ComponentChildren }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Unable to render the admin page.", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <section
          class="rounded-xl border border-red-200 bg-white p-6 shadow-sm sm:p-8"
          role="alert"
        >
          <h1 class="text-xl font-bold text-slate-900">This page couldn’t be loaded</h1>
          <p class="mt-2 text-slate-600">Try again. If the problem continues, refresh the page.</p>
          <Button
            variant="primary"
            class="mt-5"
            onClick={() => window.location.reload()}
            type="button"
          >
            Refresh page
          </Button>
        </section>
      );
    }

    return this.props.children;
  }
}

function PageLoader() {
  return (
    <output
      aria-live="polite"
      class="flex min-h-48 items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-slate-600 shadow-sm"
    >
      <span class="mr-3 size-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-primary" />
      Loading page…
    </output>
  );
}
