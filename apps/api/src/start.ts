import { buildServer } from "./server.js";
import { config } from "./config.js";

const app = buildServer();

await app.listen({ host: "0.0.0.0", port: config.port });

const shutdown = async () => {
  await app.close();
  process.exit(0);
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
