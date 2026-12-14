import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { serviceDefinitionSchema } from "@thecaringplace/open-pantry-contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const serviceApi = vi.hoisted(() => ({
  getServiceDefinition: vi.fn(),
  listServiceDefinitionsPage: vi.fn(),
}));

vi.mock("../src/services/api.js", () => serviceApi);

import { ServiceAdministrationPicker } from "../src/components/ServiceAdministrationPicker.js";

afterEach(cleanup);

const service = serviceDefinitionSchema.parse({
  id: "service-1",
  name: "Food box",
  categoryId: "category-1",
  active: true,
  customFields: {},
  createdBy: null,
  createdAt: new Date().toISOString(),
  updatedBy: null,
  updatedAt: new Date().toISOString(),
});

describe("ServiceAdministrationPicker", () => {
  beforeEach(() => {
    serviceApi.listServiceDefinitionsPage.mockResolvedValue({ items: [service] });
  });

  it("loads and selects a service definition", async () => {
    const onSelect = vi.fn();

    render(
      <ServiceAdministrationPicker
        administrations={[]}
        label="Service"
        onSelect={onSelect}
        pendingService={undefined}
        servicesById={new Map()}
      />,
    );

    const picker = await screen.findByRole("combobox", { name: "Service" });
    await screen.findByRole("option", { name: "Food box" });
    fireEvent.change(picker, { target: { value: service.id } });

    expect(onSelect).toHaveBeenCalledWith(service);
  });
});
