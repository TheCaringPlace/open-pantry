import { useState } from "preact/hooks";
import { useQuery } from "@tanstack/preact-query";
import { ErrorContent, Button, Notice } from "@thecaringplace/open-pantry-ui";
import { PageHeading } from "../components/PageHeading.js";
import { useRecentItem } from "../home/useRecentItem.js";
import { getFinancialBudgets, getFinancialCategories } from "../reports/api.js";
import { FinancialSummaryEditTab } from "./FinancialSummaryEditTab.js";
import { FinancialSummaryImportTab } from "./FinancialSummaryImportTab.js";
import { FinancialSummaryViewTab } from "./FinancialSummaryViewTab.js";

type FinancialTab = "view" | "edit" | "import";

export default function FinancialSummariesPage() {
  useRecentItem({ type: "page", link: "/portal/financials/summaries" });
  const [activeTab, setActiveTab] = useState<FinancialTab>("view");
  const settingsQuery = useQuery({
    queryKey: ["financial-settings"],
    queryFn: async () => {
      const [categories, budgets] = await Promise.all([
        getFinancialCategories(),
        getFinancialBudgets(),
      ]);
      return { categories, budgets };
    },
  });
  const categories = settingsQuery.data?.categories ?? null;
  const budgets = settingsQuery.data?.budgets ?? null;
  const settingsLoading = settingsQuery.isPending;
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState<string | Error | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function reportSaved(message: string) {
    setNotice(message);
    setError(null);
    setRefreshVersion((version) => version + 1);
  }

  function reportImported(message: string) {
    setNotice(message);
    setError(null);
    setRefreshVersion((version) => version + 1);
  }

  return (
    <div class="max-w-6xl space-y-6">
      <PageHeading title="Income and expenses" />
      {error && (
        <Notice tone="warning" role="alert">
          <ErrorContent error={error} />
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}

      <div
        aria-label="Income and expense sections"
        class="border-b border-slate-200"
        role="tablist"
      >
        <TabButton
          id="financial-view-tab"
          selected={activeTab === "view"}
          onSelect={() => setActiveTab("view")}
        >
          View
        </TabButton>
        <TabButton
          id="financial-edit-tab"
          selected={activeTab === "edit"}
          onSelect={() => setActiveTab("edit")}
        >
          Edit
        </TabButton>
        <TabButton
          id="financial-import-tab"
          selected={activeTab === "import"}
          onSelect={() => setActiveTab("import")}
        >
          Import
        </TabButton>
      </div>

      <section
        aria-labelledby="financial-view-tab"
        class="space-y-4"
        hidden={activeTab !== "view"}
        id="financial-view-panel"
        role="tabpanel"
      >
        <FinancialSummaryViewTab
          active={activeTab === "view"}
          onError={setError}
          refreshVersion={refreshVersion}
        />
      </section>

      <section
        aria-labelledby="financial-edit-tab"
        class="space-y-5"
        hidden={activeTab !== "edit"}
        id="financial-edit-panel"
        role="tabpanel"
      >
        <FinancialSummaryEditTab
          active={activeTab === "edit"}
          budgets={budgets}
          categories={categories}
          onError={setError}
          onSaved={reportSaved}
          settingsLoading={settingsLoading}
        />
      </section>

      <section
        aria-labelledby="financial-import-tab"
        class="space-y-4"
        hidden={activeTab !== "import"}
        id="financial-import-panel"
        role="tabpanel"
      >
        <FinancialSummaryImportTab
          budgets={budgets}
          categories={categories}
          onError={setError}
          onImported={reportImported}
          settingsLoading={settingsLoading}
        />
      </section>
    </div>
  );
}

function TabButton(props: {
  id: string;
  selected: boolean;
  onSelect: () => void;
  children: string;
}) {
  return (
    <Button
      aria-controls={props.id.replace("tab", "panel")}
      aria-selected={props.selected}
      class={`border-b-2 px-4 py-3 text-sm font-semibold ${props.selected ? "border-emerald-700 text-emerald-800" : "border-transparent text-slate-600 hover:text-slate-900"}`}
      id={props.id}
      onClick={props.onSelect}
      role="tab"
      type="button"
      variant="tab"
    >
      {props.children}
    </Button>
  );
}
