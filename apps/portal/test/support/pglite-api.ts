import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { getMigrations } from "better-auth/db/migration";
import { createPersistence } from "@thecaringplace/open-pantry-persistence";
import { createPantryAuth } from "@thecaringplace/open-pantry-auth";
import { createPortalServer } from "@thecaringplace/open-pantry-portal-api/portal-server.js";
import { sendPasswordSetupEmail } from "@thecaringplace/open-pantry-portal-api/mail/password-setup.js";

export interface PGliteApi {
  url: string;
  createAdministrator(): Promise<void>;
  close(): Promise<void>;
}

interface TestFastifyServer {
  close(): Promise<void>;
  listen(options: { host: string; port: number }): Promise<string>;
}

export async function startPGliteApi(): Promise<PGliteApi> {
  const database = await PGlite.create();
  const socketServer = new PGLiteSocketServer({ db: database, port: 0, maxConnections: 10 });
  let persistence: ReturnType<typeof createPersistence> | undefined;
  let app: TestFastifyServer | undefined;
  let socketStarted = false;

  try {
    await socketServer.start();
    socketStarted = true;
    const authDatabaseUrl = `postgres://postgres:postgres@${socketServer.getServerConn()}/postgres`;
    persistence = createPersistence(authDatabaseUrl);
    await persistence.migrate();
    const auth = createPantryAuth(persistence.betterAuthPool, sendPasswordSetupEmail);
    await (await getMigrations(auth.options)).runMigrations();
    app = createPortalServer(persistence, auth);
    const url = await app.listen({ host: "127.0.0.1", port: 0 });

    return {
      url,
      async createAdministrator() {
        await auth.api.createUser({
          body: {
            email: "portal-admin@example.test",
            name: "Portal Integration Admin",
            password: "portal-integration-password-123",
            role: "admin",
          },
        });
      },
      async close() {
        await app?.close();
        await socketServer.stop();
        await database.close();
      },
    };
  } catch (error) {
    if (app) {
      await app.close();
    } else {
      await persistence?.close();
    }
    if (socketStarted) {
      await socketServer.stop();
    }
    await database.close();
    throw error;
  }
}
