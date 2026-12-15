import { cleanup, fireEvent, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { DataExportButton } from "../src/components/DataExportButton.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

const dialogPrototype = HTMLDialogElement.prototype;
const originalShowModal = Object.getOwnPropertyDescriptor(dialogPrototype, "showModal");
const originalClose = Object.getOwnPropertyDescriptor(dialogPrototype, "close");

afterEach(() => {
  cleanup();
  if (originalShowModal) {
    Object.defineProperty(dialogPrototype, "showModal", originalShowModal);
  } else {
    Reflect.deleteProperty(dialogPrototype, "showModal");
  }
  if (originalClose) {
    Object.defineProperty(dialogPrototype, "close", originalClose);
  } else {
    Reflect.deleteProperty(dialogPrototype, "close");
  }
});

describe("DataExportButton field chooser", () => {
  it("hides export when the user does not have operational access", () => {
    renderWithPortalAuth(
      <DataExportButton<Record<string, string>>
        columns={[{ key: "name", label: "Name", value: (row) => row.name }]}
        filename="test"
        loadRows={async () => []}
      />,
      [],
    );

    expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
  });

  it("sorts fields alphabetically and filters the list without changing selections", () => {
    const originalBodyOverflow = document.body.style.overflow;
    Object.defineProperty(dialogPrototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    Object.defineProperty(dialogPrototype, "close", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.removeAttribute("open");
      },
    });
    const { container } = renderWithPortalAuth(
      <DataExportButton<Record<string, string>>
        columns={[
          { key: "zulu", label: "Zulu", value: (row) => row.zulu },
          { key: "alpha", label: "Alpha", value: (row) => row.alpha },
          { key: "mike", label: "Mike", value: (row) => row.mike },
        ]}
        filename="test"
        loadRows={async () => []}
      />,
      ["manageOperations"],
    );
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    const dialog = container.querySelector("dialog");
    if (!(dialog instanceof HTMLDialogElement)) {
      throw new Error("Expected export dialog to render.");
    }
    expect(document.body.style.overflow).toBe("hidden");
    expect(dialog.classList.contains("overscroll-contain")).toBe(true);
    expect(container.querySelector("fieldset")?.classList.contains("overscroll-contain")).toBe(
      true,
    );

    const getFieldLabels = () =>
      [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map(
        (checkbox) => {
          const label = checkbox.parentElement;
          if (!label) {
            throw new Error("Expected each field checkbox to have a label.");
          }
          return label.textContent.trim();
        },
      );
    expect(getFieldLabels()).toEqual(["Alpha", "Mike", "Zulu"]);

    const filter = container.querySelector<HTMLInputElement>('input[type="search"]');
    if (!filter) {
      throw new Error("Expected field filter to render.");
    }
    fireEvent.input(filter, { target: { value: "mike" } });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    expect(screen.getByRole<HTMLInputElement>("checkbox").checked).toBe(true);

    fireEvent.input(filter, { target: { value: "" } });
    expect(getFieldLabels()).toHaveLength(3);
    expect(
      [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].every(
        (checkbox) => checkbox.checked,
      ),
    ).toBe(true);

    fireEvent.input(filter, { target: { value: "mike" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.input(filter, { target: { value: "" } });
    expect(
      [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].every(
        (checkbox) => checkbox.checked,
      ),
    ).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.body.style.overflow).toBe(originalBodyOverflow);
  });
});
