import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JsonTransferActions } from "../src/components/JsonTransferActions.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("JsonTransferActions", () => {
  it("renders export and import actions and forwards their events", () => {
    const onExport = vi.fn();
    const onFileChange = vi.fn();
    const inputClick = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});

    render(
      <JsonTransferActions
        exportDescription="Download settings."
        importDescription="Upload settings."
        exportLabel="Export settings"
        chooseFileLabel="Choose settings file"
        fileInputLabel="Choose a JSON file"
        working={false}
        onExport={onExport}
        onFileChange={onFileChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose settings file" }));
    fireEvent.change(screen.getByLabelText("Choose a JSON file"));

    expect(onExport).toHaveBeenCalledOnce();
    expect(inputClick).toHaveBeenCalledOnce();
    expect(onFileChange).toHaveBeenCalledOnce();
  });

  it("disables both actions while a transfer is in progress", () => {
    render(
      <JsonTransferActions
        exportDescription="Download settings."
        importDescription="Upload settings."
        exportLabel="Export settings"
        chooseFileLabel="Choose settings file"
        fileInputLabel="Choose a JSON file"
        working={true}
        onExport={() => {}}
        onFileChange={() => {}}
      />,
    );

    expect(
      screen
        .getAllByRole("button", { name: "Please wait…" })
        .every((button) => button.hasAttribute("disabled")),
    ).toBe(true);
    expect(screen.getByLabelText("Choose a JSON file").hasAttribute("disabled")).toBe(true);
  });
});
