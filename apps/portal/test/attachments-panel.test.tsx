import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntityAttachmentsPanel } from "../src/attachments/EntityAttachmentsPanel.js";

const attachmentFixture = {
  id: "attachment-1",
  createdBy: "staff-1",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedBy: "staff-1",
  updatedAt: "2026-12-01T10:00:00.000Z",
  originalName: "supporting-document.pdf",
  contentType: "application/pdf",
  sizeBytes: 2048,
  description: "Original description",
  tags: ["invoice"],
  entityType: "person",
  entityId: "person-1",
  canModify: true,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("entity attachments panel", () => {
  it("shows details as text until editing and saves changes from the edit form", async () => {
    let attachment = attachmentFixture;
    let patchBody: BodyInit | null | undefined;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      let url: string;
      if (input instanceof Request) {
        url = input.url;
      } else if (input instanceof URL) {
        url = input.href;
      } else {
        url = input;
      }
      if (url.endsWith("/attachments/tags")) {
        return new Response(JSON.stringify(["invoice", "urgent"]), { status: 200 });
      }
      if (init?.method === "PATCH") {
        patchBody = init.body;
        attachment = {
          ...attachment,
          description: "Updated description",
          tags: ["invoice", "urgent"],
        };
        return new Response("{}", { status: 200 });
      }
      return new Response(JSON.stringify([attachment]), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<EntityAttachmentsPanel entityId="person-1" entityType="person" />);

    expect(await screen.findByText("Original description")).toBeTruthy();
    expect(screen.getByText("invoice", { selector: "p" })).toBeTruthy();
    expect(screen.queryByLabelText("Description for supporting-document.pdf")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Download supporting-document.pdf" })
        .getAttribute("data-native"),
    ).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit supporting-document.pdf" }));
    const description = screen.getByLabelText("Description for supporting-document.pdf");
    fireEvent.input(description, { target: { value: "Updated description" } });
    const urgentCheckboxes = screen.getAllByLabelText("urgent");
    const attachmentUrgentCheckbox = urgentCheckboxes[1];
    if (!attachmentUrgentCheckbox) {
      throw new Error("Expected the attachment tag checkbox to be present.");
    }
    fireEvent.click(attachmentUrgentCheckbox);
    fireEvent.click(screen.getByRole("button", { name: "Save supporting-document.pdf" }));

    await waitFor(() => {
      expect(screen.getByText("Updated description")).toBeTruthy();
      expect(screen.getByText("invoice, urgent")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/attachments/attachment-1",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(patchBody).toBe(
      JSON.stringify({ description: "Updated description", tags: ["invoice", "urgent"] }),
    );
  });
});
