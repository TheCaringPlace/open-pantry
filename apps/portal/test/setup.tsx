import { vi } from "vitest";

vi.mock("@testing-library/preact", async (importOriginal) => {
  const testingLibrary = await importOriginal<typeof import("@testing-library/preact")>();
  const { h } = await import("preact");
  const { PantryQueryProvider } = await import("@thecaringplace/open-pantry-query");

  return {
    ...testingLibrary,
    render: (
      ui: Parameters<typeof testingLibrary.render>[0],
      options?: Parameters<typeof testingLibrary.render>[1],
    ) =>
      testingLibrary.render(h(PantryQueryProvider, { cacheScope: "test", children: ui }), options),
  };
});
