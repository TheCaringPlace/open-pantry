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

    if (!userMenu || !summary) {
      throw new Error("Expected the user menu and summary to render.");
    }
    fireEvent.click(summary);
    expect(userMenu.open).toBe(true);

    fireEvent.mouseLeave(userMenu);
    expect(userMenu.open).toBe(false);
  });

  it("closes when the user clicks outside the menu", () => {
    const { container } = render(
      <PortalLayout activePath="/portal" access={[]} displayName="Alex King">
        <div>Portal content</div>
      </PortalLayout>,
    );
    const userMenu = container.querySelector("details");
    const summary = screen.getByText("AK").closest("summary");

    if (!userMenu || !summary) {
      throw new Error("Expected the user menu and summary to render.");
    }
    fireEvent.click(summary);
    expect(userMenu.open).toBe(true);

    fireEvent.pointerDown(screen.getByText("Portal content"));
    expect(userMenu.open).toBe(false);
  });
});

describe("PortalLayout main navigation", () => {
  it("uses one navigation landmark and toggles the mobile menu", () => {
    render(
      <PortalLayout activePath="/portal/reports" access={["viewReports"]} displayName="Alex King">
        <div>Portal content</div>
      </PortalLayout>,
    );

    expect(screen.getAllByRole("navigation", { name: "Main navigation" })).toHaveLength(1);
    const menuButton = screen.getByRole("button", { name: "Open main navigation" });
    fireEvent.click(menuButton);
    expect(menuButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Reports" })).toBeTruthy();
  });
});

describe("PortalLayout section navigation", () => {
  it("gives people pages the full-width content area without a section sidebar", () => {
    const { container } = render(
      <PortalLayout activePath="/portal/people" access={["readContent"]} displayName="Alex King">
        <div>People content</div>
      </PortalLayout>,
    );

    expect(screen.queryByRole("navigation", { name: /section navigation/ })).toBeNull();
    expect(container.querySelector("main > div")?.className).toContain("max-w-7xl");
  });

  it("lists visits under Admin operations", () => {
    render(
      <PortalLayout
        activePath="/portal/visits"
        access={["manageOperations"]}
        displayName="Alex King"
      >
        <div>Visits content</div>
      </PortalLayout>,
    );

    const operationsNavigation = screen.getByRole("navigation", {
      name: "Admin section navigation",
    });
    expect(operationsNavigation.textContent).toContain("Operations");
    expect(operationsNavigation.textContent).toContain("Visits");
    expect(screen.getByRole("link", { name: "Visits" }).getAttribute("href")).toBe(
      "/portal/visits",
    );
  });
});
