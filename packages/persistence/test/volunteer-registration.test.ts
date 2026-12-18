import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { defaultFacilityHours } from "@thecaringplace/open-pantry-contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applicationSchemaSql, createPersistence } from "../src/index.js";

describe("volunteer registration persistence", () => {
  const database = new PGlite();
  const server = new PGLiteSocketServer({ db: database, port: 0 });
  let persistence: ReturnType<typeof createPersistence>;
  const registration = {
    id: "shift-1",
    firstName: "Jamie",
    lastName: "Rivera",
    birthday: "1989-07-12",
    facilityId: "pantry-1",
    now: new Date("2026-01-02T09:00:00Z"),
    getAutoClockOutAt: () => "2026-01-02T17:00:00.000Z",
  };

  beforeAll(async () => {
    await database.exec(applicationSchemaSql);
    await database.query(
      "insert into facilities (id, name, services, hours) values ($1, $2, $3, $4)",
      [
        registration.facilityId,
        "Community Pantry",
        JSON.stringify([]),
        JSON.stringify(defaultFacilityHours),
      ],
    );
    await database.exec(`
      insert into people (id, "firstName", "lastName", birthday, roles, status) values
        ('person-1', 'Jamie', 'Rivera', '1989-07-12', array['client', 'donor'], 'active'),
        ('person-2', 'Jordan', 'Cole', '1993-10-28', array['client'], 'active');
    `);
    await server.start();
    persistence = createPersistence(
      `postgres://postgres:postgres@${server.getServerConn()}/postgres`,
    );
  });

  afterAll(async () => {
    await persistence?.close();
    await server.stop();
    await database.close();
  });

  it("reuses the existing person and returns the same open shift on retry", async () => {
    const result = await persistence.timeEntryRepository.registerVolunteer(registration);
    expect(result).toMatchObject({
      status: "reused",
      person: { id: "person-1" },
      currentEntry: {
        id: registration.id,
        personId: "person-1",
        facilityId: registration.facilityId,
      },
    });
    expect(await persistence.peopleRepository.getById("person-1")).toMatchObject({
      roles: ["client", "donor", "volunteer"],
      birthdayMonth: 7,
      birthdayDay: 12,
    });

    const retry = await persistence.timeEntryRepository.registerVolunteer({
      ...registration,
      id: "retry",
    });
    expect(retry).toMatchObject({ status: "reused", currentEntry: { id: registration.id } });
    expect(await persistence.timeEntryRepository.getById("retry")).toBeUndefined();
  });

  it("rolls back changes to the person when clock-in fails", async () => {
    const clockInError = new Error("unable to determine site closing time");
    await expect(
      persistence.timeEntryRepository.registerVolunteer({
        ...registration,
        id: "failed-shift",
        firstName: "Jordan",
        lastName: "Cole",
        birthday: "1993-10-28",
        getAutoClockOutAt: () => {
          throw clockInError;
        },
      }),
    ).rejects.toBe(clockInError);

    expect(await persistence.peopleRepository.getById("person-2")).toMatchObject({
      roles: ["client"],
      birthdayMonth: null,
      birthdayDay: null,
      updatedBy: null,
    });
    expect(await persistence.timeEntryRepository.getOpenEntry("person-2")).toBeUndefined();
  });
});
