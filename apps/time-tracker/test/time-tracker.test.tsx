import { act, cleanup, fireEvent, render, screen } from "@testing-library/preact";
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
  personId: "volunteer-1",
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
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.replaceState({}, "", "/");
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
      if (path === "/api/time-tracking/person-lookup") {
        expect(await requestBody(input, init)).toEqual({
          facilityId: "facility-1",
          lastName: "Nguyen",
          birthday: "02-14",
          trackerToken: "tracker-token",
        });
        return jsonResponse({
          facilityId: "facility-1",
          sessionToken: "person-session-1",
          displayName: "Avery Nguyen",
          personId: "volunteer-1",
          currentEntry: null,
        });
      }
      if (path === "/api/time-tracking/clock-in") {
        expect(await requestBody(input, init)).toEqual({ sessionToken: "person-session-1" });
        return jsonResponse({ timeEntry, sessionToken: "person-session-2" });
      }
      if (path === "/api/time-tracking/clock-out") {
        expect(await requestBody(input, init)).toEqual({ sessionToken: "person-session-2" });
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
    fireEvent.click(screen.getByRole("button", { name: "Start volunteering" }));
    expect(await screen.findByText("Your volunteer time is active")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Finish volunteering" }));
    expect(await screen.findByText(/Your volunteer time ended at/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Find your account" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([null, timeEntry])(
    "registers from sign-in with current entry %j",
    async (currentEntry) => {
      localStorage.setItem("pantry-time-tracker", JSON.stringify(tracker));
      const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(requestPath(input)).toBe("/api/time-tracking/volunteers");
        expect(await requestBody(input, init)).toEqual({
          firstName: "Avery",
          lastName: "Nguyen",
          birthday: "1996-02-29",
          facilityId: "facility-1",
          trackerToken: "tracker-token",
        });
        return jsonResponse({
          facilityId: "facility-1",
          sessionToken: "person-session-1",
          displayName: "Avery Nguyen",
          personId: "volunteer-1",
          currentEntry,
        });
      });
      vi.stubGlobal("fetch", fetchMock);
      render(<TimeTrackingApp />);

      fireEvent.click(screen.getByRole("button", { name: "Register to volunteer" }));
      fireEvent.input(screen.getByLabelText("First name"), { target: { value: "Unused" } });
      fireEvent.click(screen.getByRole("button", { name: "Back to sign in" }));
      expect(screen.getByRole("heading", { name: "Find your account" })).toBeTruthy();
      expect(fetchMock).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Register to volunteer" }));
      expect(screen.getByLabelText<HTMLInputElement>("First name").value).toBe("");
      fireEvent.input(screen.getByLabelText("First name"), { target: { value: " Avery " } });
      fireEvent.input(screen.getByLabelText("Last name"), { target: { value: "Nguyen" } });
      fireEvent.input(screen.getByLabelText("Date of birth"), { target: { value: "1996-02-29" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));

      expect(await screen.findByRole("heading", { name: "Avery Nguyen" })).toBeTruthy();
      if (currentEntry) {
        expect(screen.getByText("You’re clocked in.")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Start volunteering" })).toBeNull();
      } else {
        expect(screen.getByRole("button", { name: "Start volunteering" })).toBeTruthy();
      }
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("looks up a volunteer from a badge scan without focus or scanner prefix configuration", async () => {
    localStorage.setItem("pantry-time-tracker", JSON.stringify(tracker));
    const badgeToken = "1".repeat(24);
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = requestPath(input);
      if (path === "/api/time-tracking/badge-lookup") {
        expect(await requestBody(input, init)).toEqual({
          facilityId: "facility-1",
          badgeToken,
          trackerToken: "tracker-token",
        });
        return jsonResponse({
          facilityId: "facility-1",
          sessionToken: "person-session-1",
          displayName: "Avery Nguyen",
          personId: "volunteer-1",
          currentEntry: null,
        });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    const timeoutSpy = vi.spyOn(window, "setTimeout");
    render(<TimeTrackingApp />);

    expect(document.activeElement).toBe(document.body);
    for (const key of `~OP1:${badgeToken}`) {
      fireEvent.keyDown(document, { key });
    }

    expect(await screen.findByRole("heading", { name: "Avery Nguyen" })).toBeTruthy();
    expect((await screen.findByRole("timer")).textContent).toContain("1:00");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const idleTimeoutCalls = () =>
      timeoutSpy.mock.calls.filter(([, delay]) => delay === 60_000).length;
    const initialIdleTimeoutCount = idleTimeoutCalls();
    fireEvent.keyDown(document, { key: "a" });
    expect(screen.getByRole("timer").textContent).toContain("1:00");
    expect(idleTimeoutCalls()).toBe(initialIdleTimeoutCount + 1);

    let timeoutIndex = -1;
    timeoutSpy.mock.calls.forEach(([, delay], index) => {
      if (delay === 60_000) {
        timeoutIndex = index;
      }
    });
    const expireLookup = timeoutSpy.mock.calls[timeoutIndex]?.[0];
    if (!expireLookup) {
      throw new Error("Expected the idle timeout callback to be scheduled.");
    }
    await act(async () => expireLookup());
    expect(screen.getByRole("heading", { name: "Find your account" })).toBeTruthy();
    expect(
      screen.getByText("For privacy, your lookup expired. Scan your badge to continue."),
    ).toBeTruthy();
  });

  it("confirms changing locations while a volunteer shift is active", async () => {
    localStorage.setItem("pantry-time-tracker", JSON.stringify(tracker));
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const path = requestPath(input);
      if (path === "/api/time-tracking/badge-lookup") {
        return jsonResponse({
          facilityId: "facility-1",
          sessionToken: "person-session-1",
          displayName: "Avery Nguyen",
          personId: "volunteer-1",
          currentEntry: timeEntry,
        });
      }
      if (path === "/api/time-tracking/facilities") {
        return jsonResponse({ facilities: [{ id: "facility-1", name: "North Pantry" }] });
      }
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<TimeTrackingApp />);

    for (const key of `~OP1:${"1".repeat(24)}`) {
      fireEvent.keyDown(document, { key });
    }
    expect(await screen.findByRole("heading", { name: "Avery Nguyen" })).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Kiosk settings"));
    const changeLocationButton = screen.getByRole("button", { name: "Change location" });
    fireEvent.click(changeLocationButton);
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("pantry-time-tracker")).toBe(JSON.stringify(tracker));

    fireEvent.click(changeLocationButton);
    expect(window.confirm).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("pantry-time-tracker")).toBeNull();
    expect(await screen.findByRole("combobox", { name: "Location" })).toBeTruthy();
  });

  it("shows received keys in scanner debug mode", () => {
    window.history.replaceState({}, "", "/time-tracker/?scannerDebug=1");
    render(<TimeTrackingApp />);

    for (const key of "~OP1:abc") {
      fireEvent.keyDown(document, { key });
    }
    fireEvent.keyDown(document, { key: "Enter" });

    expect(screen.getByText("~OP1:abc[Enter]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Waiting for keyboard input…")).toBeTruthy();
  });
});
