import { PageHeading } from "../components/PageHeading.js";

export function NotFoundPage() {
  return (
    <div class="space-y-6">
      <PageHeading title="Page not found" />
      <section class="rounded-xl border border-slate-200 bg-white p-6">
        <p class="text-slate-700">That administration page could not be found.</p>
        <a
          class="mt-4 inline-block font-semibold text-brand-primary hover:underline"
          href="/portal/users"
        >
          Go to users
        </a>
      </section>
    </div>
  );
}
