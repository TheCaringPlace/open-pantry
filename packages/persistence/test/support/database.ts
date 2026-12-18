import type { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createPersistence } from "../../src/index.js";

export async function connectTestDatabase(database: PGlite) {
  const socket = new PGLiteSocketServer({ db: database, port: 0, maxConnections: 10 });
  await socket.start();
  const persistence = createPersistence(
    `postgres://postgres:postgres@${socket.getServerConn()}/postgres`,
  );
  return {
    persistence,
    close: async () => {
      await persistence.close();
      await socket.stop();
      await database.close();
    },
  };
}
