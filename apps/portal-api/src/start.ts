import { buildPortalServer } from "./portal-server.js";
import { config } from "@thecaringplace/open-pantry-api-common/config.js";

const app = buildPortalServer();

await app.listen({ host: "0.0.0.0", port: config.port });

const shutdown = async () => {
  await app.close();
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
