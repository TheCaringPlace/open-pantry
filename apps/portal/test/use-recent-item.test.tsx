import { cleanup, render } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RecentItemReference } from "@thecaringplace/open-pantry-contracts";

const { recordRecentItem } = vi.hoisted(() => ({ recordRecentItem: vi.fn() }));

vi.mock("../src/home/recent-items-api.js", () => ({ recordRecentItem }));

import { useRecentItem } from "../src/home/useRecentItem.js";

afterEach(cleanup);

function RecentItemHookHarness({ item }: { item: RecentItemReference | null }) {
  useRecentItem(item);
  return null;
}

describe("useRecentItem", () => {
  it("does not record an item when there is no recent item", () => {
    render(<RecentItemHookHarness item={null} />);

    expect(recordRecentItem).not.toHaveBeenCalled();
  });
});
