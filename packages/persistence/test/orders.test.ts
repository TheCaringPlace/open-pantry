import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  type CompleteOrder,
  type ProductCategoriesConfiguration,
} from "@thecaringplace/open-pantry-contracts";
import { expect, it } from "vitest";
import { createPersistence } from "../src/index.js";

it("rolls back the visit when the stock update fails and lets the same order be retried", async () => {
  const database = new PGlite();
  const socket = new PGLiteSocketServer({ db: database, port: 0, maxConnections: 10 });
  await socket.start();
  const persistence = createPersistence(
    `postgres://postgres:postgres@${socket.getServerConn()}/postgres`,
  );

  try {
    await persistence.migrate();
    await database.exec(`
      insert into facilities (id, name, services, hours) values ('pantry', 'Pantry', '[]', '{}');
      insert into people (id, roles) values ('client', array['client']);
      insert into "serviceCategories" (id, name, requirements) values ('food', 'Food', '{}');
      insert into "serviceDefinitions" (id, name, "categoryId", active)
        values ('pantry-service', 'Food pantry', 'food', true);
    `);
    const size = { id: randomUUID(), label: "1–2" };
    const category = { id: randomUUID(), name: "Protein", limits: { [size.id]: 2 } };
    const configuration: ProductCategoriesConfiguration = {
      familySizeOptions: [size],
      categories: [category],
    };
    const readCategories = async () => configuration;
    const repository = persistence.orderRepository;
    const formId = randomUUID();
    const form = {
      id: formId,
      name: "Pantry order",
      categoryIds: [category.id],
      facilityIds: ["pantry"],
    };
    const readForms = async () => ({
      revision: null,
      forms: [{ ...form, serviceId: "pantry-service" }],
    });
    const product = {
      categoryId: category.id,
      name: "Beans",
      status: "on_hand" as const,
      quantity: 3,
    };
    const created = await repository.changeProduct(
      "pantry",
      { kind: "create", product },
      readCategories,
    );
    if (created.kind !== "saved") {
      throw new Error("Could not create fixture product.");
    }
    const beans = {
      id: created.product.id,
      name: product.name,
      status: product.status,
      quantity: product.quantity,
    };
    const order: CompleteOrder = {
      id: randomUUID(),
      clientId: "client",
      facilityId: "pantry",
      familySizeOptionId: size.id,
      formId,
      customFields: {},
      notes: "",
      products: [{ productId: beans.id, quantity: 2 }],
      resources: [],
    };
    await database.query(
      `insert into visits (id, "clientId", "occurredAt", status, "createdBy", "updatedBy", "legacyId")
       values ($1, 'client', '2026-03-01T10:00:00Z', 'in_progress', 'volunteer', 'volunteer', '')`,
      [order.id],
    );
    await expect(repository.saveDraft(order, "volunteer")).resolves.toBe(true);
    await expect(repository.getDraft(order.id, "volunteer")).resolves.toEqual(order);
    const actualOrder = { ...order, products: [{ productId: beans.id, quantity: 1 }] };

    await database.exec(`
      create function reject_stock_update() returns trigger language plpgsql as $$
      begin
        raise exception 'stock update failed';
      end;
      $$;
      create trigger reject_stock_update before update on products
        for each row execute function reject_stock_update();
    `);
    await expect(
      repository.complete(actualOrder, "volunteer", readCategories, readForms),
    ).rejects.toThrow("stock update failed");
    const visits = await database.query(`select id, status from visits`);
    expect(visits.rows).toEqual([{ id: order.id, status: "in_progress" }]);
    expect((await database.query(`select * from "visitAdministrations"`)).rows).toEqual([]);
    await expect(repository.getDraft(order.id, "volunteer")).resolves.toEqual(order);
    expect(
      (await repository.getSetup("pantry", readCategories, readForms))?.catalog.categories[0]
        ?.products,
    ).toEqual([beans]);

    await database.exec(`drop trigger reject_stock_update on products`);
    await expect(
      repository.complete(actualOrder, "volunteer", readCategories, readForms),
    ).resolves.toEqual({
      visitId: order.id,
      visitCompleted: true,
    });
    await expect(
      repository.complete(actualOrder, "volunteer", readCategories, readForms),
    ).resolves.toEqual({
      visitId: order.id,
      visitCompleted: true,
    });
    expect(
      (await repository.getSetup("pantry", readCategories, readForms))?.catalog.categories[0]
        ?.products,
    ).toEqual([{ ...beans, quantity: 2 }]);
    await expect(repository.getDraft(order.id, "volunteer")).resolves.toBeNull();
    const completed = await database.query(
      `select "serviceId", "serviceName", quantity, "customFields", "order" is not null as "hasOrder" from "visitAdministrations"`,
    );
    expect(completed.rows).toEqual([
      {
        serviceId: "pantry-service",
        serviceName: "Food pantry",
        quantity: 1,
        customFields: {},
        hasOrder: true,
      },
    ]);
  } finally {
    await persistence.close();
    await socket.stop();
    await database.close();
  }
});
