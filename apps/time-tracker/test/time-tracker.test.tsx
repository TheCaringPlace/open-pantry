import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimeTrackingApp } from "../src/TimeTrackingApp.js";

const tracker = {
  facility: {
    id: "facility-1",
    name: "North Pantry",
    timezone: "America/Los_Angeles",
    hours: {
      monday: { open: null, close: null },
      tuesday: { open: null, close: null },
      wednesday: { open: null, close: null },
      thursday: { open: null, close: null },
      friday: { open: null, close: null },
      saturday: { open: null, close: null },
      sunday: { open: null, close: null },
    },
  },
  token: "tracker-token",
};

const timeEntry = {
  id: "entry-1",
  createdBy: null,
  createdAt: "2026-01-02T09:00:00.000Z",
  updatedBy: null,
  updatedAt: "2026-01-02T09:00:00.000Z",
  volunteerId: "volunteer-1",
  clockedInAt: "2026-01-02T09:00:00.000Z",
  clockedOutAt: null,
  autoClockOutAt: null,
  facilityId: "facility-1",
  loggedTime: 0,
};

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

async function requestBody(input: RequestInfo | URL, init?: RequestInit): Promise<unknown> {
  if (typeof init?.body === "string") {
    return JSON.parse(init.body);
  }
  return input instanceof Request ? input.clone().json() : undefined;
}

function requestPath(input: RequestInfo | URL): string {
  const url = input instanceof Request ? input.url : input.toString();
  return new URL(url, window.location.origin).pathname;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  localStorage.clear();
});

describe("TimeTrackingApp", () => {
  it("sets up a tracker from the selected location and saves its configuration", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/time-tracking/facilities") {
        return jsonResponse({ facilities: [{ id: "facility-1", name: "North Pantry" }] });
      }
      if (path === "/api/time-tracking/setup") {
        expect(await requestBody(input, init)).toEqual({
          facilityId: "facility-1",
          setupCode: "SETUP-42",
        });
        return jsonResponse(tracker);
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TimeTrackingApp />);

    await screen.findByRole("option", { name: "North Pantry" });
    const location = screen.getByRole<HTMLSelectElement>("combobox", { name: "Location" });
    fireEvent.change(location, { target: { value: "facility-1" } });
    expect(location.value).toBe("facility-1");
    const setupCode = screen.getByLabelText<HTMLInputElement>("Setup code");
    fireEvent.input(setupCode, { target: { value: "  SETUP-42  " } });
    expect(setupCode.value).toBe("  SETUP-42  ");
    fireEvent.click(screen.getByRole("button", { name: "Set up tracker" }));

    expect(await screen.findByText("This tracker is set up for North Pantry.")).toBeTruthy();
    expect(localStorage.getItem("pantry-time-tracker")).toBe(JSON.stringify(tracker));
    expect(screen.getByText("Location: North Pantry")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Find your account" })).toBeTruthy();
  });

  it("looks up a volunteer and completes clock-in and clock-out", async () => {
    localStorage.setItem("pantry-time-tracker", JSON.stringify(tracker));
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/time-tracking/volunteer-lookup") {
        expect(await requestBody(input, init)).toEqual({
          facilityId: "facility-1",
          lastName: "Nguyen",
          birthday: "02-14",
          trackerToken: "tracker-token",
        });
        return jsonResponse({
          facilityId: "facility-1",
          sessionToken: "volunteer-session-1",
          displayName: "Avery Nguyen",
          volunteerId: "volunteer-1",
          currentEntry: null,
        });
      }
      if (path === "/api/time-tracking/clock-in") {
        expect(await requestBody(input, init)).toEqual({ sessionToken: "volunteer-session-1" });
        return jsonResponse({ timeEntry, sessionToken: "volunteer-session-2" });
      }
      if (path === "/api/time-tracking/clock-out") {
        expect(await requestBody(input, init)).toEqual({ sessionToken: "volunteer-session-2" });
        return jsonResponse({ id: "entry-1", clockedOutAt: "2026-01-02T17:00:00.000Z" });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TimeTrackingApp />);

    fireEvent.input(screen.getByLabelText("Last name"), { target: { value: " Nguyen " } });
    fireEvent.change(screen.getByRole("combobox", { name: "Birthday month" }), {
      target: { value: "02" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Birthday day" }), {
      target: { value: "14" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByRole("heading", { name: "Avery Nguyen" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clock in" }));
    expect(await screen.findByText("You’re clocked in")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Clock out" }));
    expect(await screen.findByText(/You’re clocked out as of/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Find your account" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
