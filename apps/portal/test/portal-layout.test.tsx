import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { PortalLayout } from "../src/components/PortalLayout.js";

afterEach(cleanup);

describe("PortalLayout user menu", () => {
  it("closes when the pointer leaves the menu", () => {
    const { container } = render(
      <PortalLayout activePath="/portal" access={[]} displayName="Alex King">
        <div>Portal content</div>
      </PortalLayout>,
    );
    const userMenu = container.querySelector("details");
    const summary = screen.getByText("AK").closest("summary");

    expect(userMenu).not.toBeNull();
    expect(summary).not.toBeNull();
    fireEvent.click(summary!);
    expect(userMenu?.open).toBe(true);

    fireEvent.mouseLeave(userMenu!);
    expect(userMenu?.open).toBe(false);
  });

  it("closes when the user clicks outside the menu", () => {
    const { container } = render(
      <PortalLayout activePath="/portal" access={[]} displayName="Alex King">
        <div>Portal content</div>
      </PortalLayout>,
    );
    const userMenu = container.querySelector("details");
    const summary = screen.getByText("AK").closest("summary");

    fireEvent.click(summary!);
    expect(userMenu?.open).toBe(true);

    fireEvent.pointerDown(screen.getByText("Portal content"));
    expect(userMenu?.open).toBe(false);
  });
});
