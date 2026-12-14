import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { Table } from "../src/components/Table.js";

afterEach(cleanup);

describe("Table loading state", () => {
  it("shows a loading status and makes current rows inactive", () => {
    const { container } = render(
      <Table loading>
        <tbody>
          <tr>
            <td>Pantry record</td>
          </tr>
        </tbody>
      </Table>,
    );

    expect(screen.getByText("Updating table results…")).toBeTruthy();
    expect(container.querySelector("table")?.hasAttribute("inert")).toBe(true);
    expect(container.querySelector("[aria-busy='true']")).toBeTruthy();
    expect(container.querySelector("svg")?.classList.contains("animate-spin")).toBe(true);
    expect(container.querySelector("svg circle")?.getAttribute("stroke-dasharray")).toBe("42 57");
    expect(container.querySelector("output")?.getAttribute("style")).toContain(
      "var(--pantry-surface)",
    );
  });
});
