import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createPersistence, type Persistence } from "@thecaringplace/open-pantry-persistence";

export async function createSettingsTable(database: PGlite) {
  await database.exec(
    'create table "applicationSettings" (key text primary key, value jsonb not null)',
  );
}

export async function connectTestPersistence(
  database: PGlite,
  getAccount: Persistence["userRepository"]["getAccount"] = async () => ({
    role: "admin",
    colorMode: "system",
    emailVerified: true,
    status: "active",
  }),
) {
  const socketServer = new PGLiteSocketServer({ db: database, port: 0, maxConnections: 10 });
  await socketServer.start();
  const connectionString = `postgres://postgres:postgres@${socketServer.getServerConn()}/postgres`;
  const rawPersistence = createPersistence(connectionString);
  const persistence: Persistence = {
    ...rawPersistence,
    userRepository: Object.assign(Object.create(rawPersistence.userRepository), { getAccount }),
  };

  const close = async () => {
    await rawPersistence.close();
    for (let turn = 0; turn < 10 && socketServer.getStats().activeConnections > 0; turn += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    await socketServer.stop();
  };

  return { persistence, close };
}
