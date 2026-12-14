import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { startPGliteApi, type PGliteApi } from "./support/pglite-api.js";

const trustedOrigin = "http://localhost:5173";
const originalScrollTo = window.scrollTo;
const originalWindowFetch = window.fetch;
const nativeFetch = globalThis.fetch.bind(globalThis);
const NativeRequest = globalThis.Request;
const NativeHeaders = globalThis.Headers;
let api: PGliteApi;
let requests: string[];

function getRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

class BrowserRequest extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input instanceof NativeRequest ? input : new URL(input, trustedOrigin), init);
  }
}

async function signInAsAdministrator() {
  const { default: App } = await import("../src/App.js");
  render(<App />);

  fireEvent.input(await screen.findByLabelText("Email"), {
    target: { value: "portal-admin@example.test" },
  });
  fireEvent.input(screen.getByLabelText("Password"), {
    target: { value: "portal-integration-password-123" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByRole("heading", { name: "Welcome to Open Pantry" });
}

describe("portal against the real API and PGlite", () => {
  // PGlite startup and auth migrations can exceed Vitest's default hook timeout on CI.
  beforeAll(async () => {
    api = await startPGliteApi();
    await api.createAdministrator();
  }, 30_000);

  beforeEach(() => {
    window.history.replaceState({}, "", "/portal/");
    requests = [];
    const cookies = new Map<string, string>();
    window.scrollTo = () => {};

    const apiFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const browserUrl = new URL(getRequestUrl(input), trustedOrigin);
      const url = new URL(`${browserUrl.pathname}${browserUrl.search}`, api.url);
      const method = input instanceof NativeRequest ? input.method : (init?.method ?? "GET");
      requests.push(`${method} ${url.pathname}`);

      const headers = new NativeHeaders(input instanceof NativeRequest ? input.headers : undefined);
      new NativeHeaders(init?.headers).forEach((value, name) => headers.set(name, value));
      headers.set("origin", trustedOrigin);
      headers.set("connection", "close");
      if (cookies.size) {
        headers.set(
          "cookie",
          [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join("; "),
        );
      }

      let body = init?.body;
      if (
        body === undefined &&
        input instanceof NativeRequest &&
        method !== "GET" &&
        method !== "HEAD"
      ) {
        body = await input.clone().arrayBuffer();
      }
      const nativeInit: RequestInit = {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
      };
      const response = await nativeFetch(url.href, nativeInit);
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(";", 1)[0];
        const separator = pair?.indexOf("=") ?? -1;
        if (separator > 0) {
          const name = pair?.slice(0, separator);
          const value = pair?.slice(separator + 1);
          if (name && value) {
            cookies.set(name, value);
          }
        }
      }
      return response;
    };
    vi.stubGlobal("fetch", apiFetch);
    vi.stubGlobal("Request", BrowserRequest);
    window.fetch = apiFetch;
  });

  afterEach(() => {
    cleanup();
    window.scrollTo = originalScrollTo;
    window.fetch = originalWindowFetch;
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await api.close();
  }, 30_000);

  it("signs in through the portal and loads dashboard data from the API", async () => {
    await signInAsAdministrator();
    await screen.findByText("Unique clients served");

    expect(requests).toContain("POST /api/auth/sign-in/email");
    expect(requests).toContain("GET /api/me");
    expect(requests.some((request) => request.startsWith("GET /api/reports/daily-activity"))).toBe(
      true,
    );

    fireEvent.click(screen.getByRole("link", { name: "Reports" }));
    const serviceSummaryLink = await screen.findByRole("link", { name: "Service summary" });
    await screen.findByRole("link", { name: "Volunteer & operations" });
    fireEvent.click(serviceSummaryLink);
    await screen.findByText("Monthly service summary");
    const reportTitle = screen.getByRole("heading", { name: "Service summary" });
    expect(reportTitle.closest("header")?.parentElement?.className).not.toContain("print:hidden");
    expect(
      screen.getByText(
        "Monthly clients and client households served, visits, service quantities, and volunteer time.",
      ),
    ).toBeTruthy();
    const metricLabel = await screen.findByText("Unique clients served");
    expect(metricLabel.closest("section")?.parentElement?.className).toContain("grid-cols-");

    fireEvent.click(await screen.findByRole("link", { name: "Client profile" }));
    await screen.findByRole("heading", { name: "Client profile" });
    await screen.findByText("Age distribution", { selector: "figcaption" });
    const clientsMetric = await screen.findByText("Unique clients served");
    expect(clientsMetric.closest("section")?.parentElement?.className).toContain("lg:grid-cols-2");
    const childrenMetric = await screen.findByText("Children (under 18)");
    expect(childrenMetric.closest("section")?.parentElement?.className).toContain("lg:grid-cols-3");
    await screen.findByText("Gender", { selector: "figcaption" });
    await screen.findByText("Children, adults, and seniors over time", { selector: "figcaption" });
    await screen.findByText("Ethnic background", { selector: "figcaption" });
    await screen.findByText("Person income bands over time", { selector: "figcaption" });
    await screen.findByText("Person income bands", { selector: "figcaption" });
    expect(screen.queryByText("Age distribution", { selector: "caption" })).toBeNull();
    expect(screen.queryByText("Gender", { selector: "caption" })).toBeNull();
    expect(screen.queryByText("Ethnic background", { selector: "caption" })).toBeNull();
    expect(screen.queryByText("Household income levels", { selector: "caption" })).toBeNull();

    fireEvent.click(await screen.findByRole("link", { name: "Services delivered" }));
    await screen.findByText("Top 5 services by quantity over time");
    await screen.findByText("Services delivered by service type", { selector: "caption" });

    fireEvent.click(await screen.findByRole("link", { name: "Visit & household member patterns" }));
    await screen.findByText("Visit frequency");
    await screen.findByText("First, second, and third+ visitors over time");
    await screen.findByText("Household member sizes");
    await screen.findByText("Household member sizes over time");
    expect(screen.queryByText("Average registered household size")).toBeNull();
    expect(
      screen.queryByText("Visit frequency in the selected period", { selector: "caption" }),
    ).toBeNull();
    expect(
      screen.queryByText("Household size among households served", { selector: "caption" }),
    ).toBeNull();
  }, 30_000);

  it("restores the person tab and selected visit when going back and forward", async () => {
    await signInAsAdministrator();
    const { route } = await import("preact-router");
    const { createPerson } = await import("../src/people/api.js");
    const { createVisit } = await import("../src/visits/api.js");
    const person = await createPerson({
      firstName: "Taylor",
      lastName: "Person",
      roles: ["client"],
    });
    const visit = await createVisit({
      clientId: person.id,
      occurredAt: "2025-01-15T12:00:00.000Z",
      status: "in_progress",
      performedByVolunteerId: null,
      legacyId: "",
      administrations: [],
    });
    const personPath = `/portal/people/${person.id}`;
    const visitDate = new Date(visit.occurredAt).toLocaleDateString();
    route(personPath);

    fireEvent.click(await screen.findByRole("tab", { name: "Visits" }));
    fireEvent.click(await screen.findByRole("button", { name: visitDate, pressed: false }));
    await screen.findByRole("tablist", { name: "Visit sections" });
    fireEvent.click(screen.getByRole("tab", { name: "Visit history" }));
    await screen.findByRole("tabpanel", { name: "Visit history" });

    window.history.back();
    await screen.findByRole("button", { name: visitDate, pressed: true });
    await screen.findByRole("tablist", { name: "Visit sections" });
    expect(screen.getByRole("tab", { name: "Visits", selected: true })).toBeTruthy();
    expect(window.location.pathname).toBe(`${personPath}/visits/${visit.id}`);

    window.history.back();
    await screen.findByRole("button", { name: visitDate, pressed: false });
    await screen.findByText("Select a visit date or add a visit.");

    window.history.back();
    await screen.findByRole("tab", { name: "Basic demographics", selected: true });

    window.history.forward();
    await screen.findByRole("tab", { name: "Visits", selected: true });
    await screen.findByRole("button", { name: visitDate, pressed: false });
    expect(window.location.pathname).toBe(`${personPath}/visits`);
  }, 30_000);
});
