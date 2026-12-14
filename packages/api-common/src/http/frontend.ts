import fastifyStatic from "@fastify/static";
import type { FastifyInstance } from "fastify";
import { extname, resolve } from "node:path";

export function registerFrontend(
  app: FastifyInstance,
  options: {
    basePath: "/portal" | "/time-tracker" | "/client-kiosk";
    directory: string;
    redirectRoot?: boolean;
  },
): void {
  const root = resolve(options.directory);
  const indexPath = resolve(root, "index.html");
  const basePath = options.basePath;

  if (options.redirectRoot !== false) {
    app.get("/robots.txt", async (_request, reply) =>
      reply.type("text/plain; charset=utf-8").send("User-agent: *\nDisallow: /\n"),
    );
    app.get("/", async (_request, reply) => reply.redirect(`${basePath}/`));
  }
  app.get(basePath, async (_request, reply) => reply.redirect(`${basePath}/`));
  app.register(
    async (frontend) => {
      frontend.register(fastifyStatic, {
        root,
        wildcard: true,
        cacheControl: false,
        setHeaders(reply, path) {
          reply.header(
            "cache-control",
            resolve(path) === indexPath ? "no-cache" : "public, max-age=31536000, immutable",
          );
        },
      });

      frontend.setNotFoundHandler((request, reply) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        const relativePath = pathname.slice(basePath.length + 1);
        if (extname(relativePath)) {
          return reply.code(404).send();
        }
        reply.header("cache-control", "no-cache");
        return reply.sendFile("index.html", { cacheControl: false });
      });
    },
    { prefix: basePath },
  );
}
