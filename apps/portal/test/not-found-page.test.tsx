import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { NotFoundPage } from "../src/pages/NotFoundPage.js";

afterEach(cleanup);

describe("NotFoundPage", () => {
  it("explains that the page is unavailable and links to users", () => {
    render(<NotFoundPage />);

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
    expect(screen.getByText("That administration page could not be found.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to users" }).getAttribute("href")).toBe(
      "/portal/users",
    );
  });
});
