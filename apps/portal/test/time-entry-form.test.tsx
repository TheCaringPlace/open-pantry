import { cleanup, fireEvent, screen, waitFor } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formFieldSchema } from "@thecaringplace/open-pantry-contracts";

const api = vi.hoisted(() => ({
  createTimeEntry: vi.fn(),
  deleteTimeEntry: vi.fn(),
  getTimeEntry: vi.fn(),
  getPerson: vi.fn(),
  listPeopleByRolePage: vi.fn(),
  updateTimeEntry: vi.fn(),
  useFormFields: vi.fn(),
}));

vi.mock("../src/time-entries/api.js", () => ({
  createTimeEntry: api.createTimeEntry,
  deleteTimeEntry: api.deleteTimeEntry,
  getTimeEntry: api.getTimeEntry,
  updateTimeEntry: api.updateTimeEntry,
}));
vi.mock("../src/people/api.js", () => ({
  getCurrentPerson: vi.fn(),
  getPerson: api.getPerson,
  listPeopleByRolePage: api.listPeopleByRolePage,
}));
vi.mock("../src/fields/useFormFields.js", () => ({ useFormFields: api.useFormFields }));
vi.mock("../src/home/useRecentItem.js", () => ({ useRecentItem: vi.fn() }));
vi.mock("../src/components/FacilityPickerField.js", () => ({
  FacilityPickerField: ({
    label,
    onSelect,
  }: {
    label: string;
    onSelect: (facility: { id: string; name: string }) => void;
  }) => (
    <button onClick={() => onSelect({ id: "facility-1", name: "Main pantry" })} type="button">
      Choose {label}
    </button>
  ),
}));
vi.mock("@thecaringplace/open-pantry-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@thecaringplace/open-pantry-ui")>();
  return {
    ...actual,
    ConfiguredFieldRenderer: ({
      field,
      onChange,
      value,
    }: {
      field: { label: string };
      onChange: (value: string) => void;
      value: string;
    }) => (
      <label>
        {field.label}
        <input
          aria-label={field.label}
          onInput={(event) => onChange(event.currentTarget.value)}
          type="datetime-local"
          value={value}
        />
      </label>
    ),
  };
});
vi.mock("../src/components/DangerZone.js", () => ({
  DangerZone: ({ onDelete, buttonLabel }: { onDelete: () => void; buttonLabel: string }) => (
    <button onClick={onDelete} type="button">
      {buttonLabel}
    </button>
  ),
}));

import TimeEntryFormPage from "../src/time-entries/TimeEntryFormPage.js";
import { ToastProvider } from "../src/components/ToastProvider.js";
import { renderWithPortalAuth } from "./renderWithPortalAuth.js";

const formFields = [
  {
    key: "personId",
    label: "Volunteer",
    fieldType: "relationship",
    referenceTarget: "people",
    isRequired: true,
    isNullable: false,
    isProtected: true,
    isVisible: true,
    isCustom: false,
    options: [],
  },
  {
    key: "facilityId",
    label: "Facility",
    fieldType: "relationship",
    referenceTarget: "facilities",
    isRequired: true,
    isNullable: false,
    isProtected: true,
    isVisible: true,
    isCustom: false,
    options: [],
  },
  {
    key: "clockedInAt",
    label: "Clocked in",
    fieldType: "datetime",
    isRequired: true,
    isNullable: false,
    isProtected: true,
    isVisible: true,
    isCustom: false,
    options: [],
  },
  {
    key: "clockedOutAt",
    label: "Clocked out",
    fieldType: "datetime",
    isRequired: false,
    isNullable: true,
    isProtected: true,
    isVisible: true,
    isCustom: false,
    options: [],
  },
  {
    key: "autoClockOutAt",
    label: "Auto clock out",
    fieldType: "datetime",
    isRequired: false,
    isNullable: true,
    isProtected: true,
    isVisible: true,
    isCustom: false,
    options: [],
  },
].map((field) => formFieldSchema.parse(field));

beforeEach(() => {
  vi.clearAllMocks();
  api.createTimeEntry.mockResolvedValue(undefined);
  api.deleteTimeEntry.mockResolvedValue(undefined);
  api.getPerson.mockResolvedValue({
    id: "volunteer-1",
    firstName: "Taylor",
    middleName: null,
    lastName: "Volunteer",
    email: "taylor@example.com",
  });
  api.useFormFields.mockReturnValue({ fields: formFields, loading: false, error: null });
  api.updateTimeEntry.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe("TimeEntryFormPage", () => {
  it("creates a time entry for a fixed volunteer", async () => {
    const onSaved = vi.fn();
    renderWithPortalAuth(
      <ToastProvider>
        <TimeEntryFormPage
          fixedPersonId="volunteer-1"
          hideAutoClockOut
          onClose={vi.fn()}
          onSaved={onSaved}
        />
      </ToastProvider>,
      ["writeContent"],
    );

    expect(await screen.findByText("Taylor Volunteer")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose Facility" }));
    fireEvent.click(screen.getByRole("button", { name: "Create time entry" }));

    await waitFor(() => {
      expect(api.createTimeEntry).toHaveBeenCalledWith(
        expect.objectContaining({
          personId: "volunteer-1",
          facilityId: "facility-1",
          clockedOutAt: null,
          autoClockOutAt: null,
        }),
      );
    });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("loads and updates an entry with an edited duration", async () => {
    const onSaved = vi.fn();
    api.getTimeEntry.mockResolvedValue({
      id: "entry-1",
      personId: "volunteer-1",
      facilityId: "facility-1",
      clockedInAt: "2026-01-01T09:00:00.000Z",
      clockedOutAt: "2026-01-01T10:00:00.000Z",
      autoClockOutAt: null,
      loggedTime: 1,
    });
    renderWithPortalAuth(
      <ToastProvider>
        <TimeEntryFormPage
          fixedPersonId="volunteer-1"
          onClose={vi.fn()}
          onSaved={onSaved}
          timeEntryId="entry-1"
        />
      </ToastProvider>,
      ["writeContent"],
    );

    const duration = await screen.findByRole("spinbutton", { name: "Duration (hours)" });
    fireEvent.input(duration, { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.updateTimeEntry).toHaveBeenCalledWith(
        "entry-1",
        expect.objectContaining({
          personId: "volunteer-1",
          facilityId: "facility-1",
          loggedTime: 1.5,
        }),
      );
    });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("deletes an entry after confirmation", async () => {
    const onSaved = vi.fn();
    api.getTimeEntry.mockResolvedValue({
      id: "entry-1",
      personId: "volunteer-1",
      facilityId: "facility-1",
      clockedInAt: "2026-01-01T09:00:00.000Z",
      clockedOutAt: null,
      autoClockOutAt: null,
      loggedTime: 0,
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderWithPortalAuth(
      <ToastProvider>
        <TimeEntryFormPage
          fixedPersonId="volunteer-1"
          onClose={vi.fn()}
          onSaved={onSaved}
          timeEntryId="entry-1"
        />
      </ToastProvider>,
      ["writeContent"],
    );

    fireEvent.click(await screen.findByRole("button", { name: "Delete time entry" }));

    await waitFor(() => expect(api.deleteTimeEntry).toHaveBeenCalledWith("entry-1"));
    expect(onSaved).toHaveBeenCalledOnce();
  });
});
