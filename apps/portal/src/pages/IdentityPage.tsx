import type { ComponentChildren } from "preact";
import { BrandLockup } from "@thecaringplace/open-pantry-ui";

export function IdentityPage({ children }: { children: ComponentChildren }) {
  return (
    <main class="min-h-screen bg-slate-100 px-4 py-10 text-slate-800 sm:px-7">
      <section class="mx-auto max-w-xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div>
          <BrandLockup />
          <h1 class="mt-3 text-3xl font-bold tracking-tight text-slate-900">Open Pantry</h1>
        </div>
        {children}
      </section>
    </main>
  );
}
