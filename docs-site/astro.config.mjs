import { fileURLToPath } from "node:url";
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import { markdownLinks } from "./markdown-links.mjs";

const repository = "https://github.com/TheCaringPlace/open-pantry";
const base = "/open-pantry";

export default defineConfig({
  site: "https://thecaringplace.github.io",
  base,
  publicDir: fileURLToPath(new URL("../docs/screenshots/", import.meta.url)),
  markdown: { processor: unified({ remarkPlugins: [[markdownLinks, { base, repository }]] }) },
  integrations: [
    starlight({
      title: "Open Pantry",
      social: [{ icon: "github", label: "GitHub", href: repository }],
      sidebar: [
        { label: "Start here", slug: "index" },
        { label: "Software comparison", slug: "feature-comparison" },
        {
          label: "At the pantry",
          items: [
            { label: "Staff Portal guide", slug: "user-guide" },
            { label: "Volunteer time clock", slug: "volunteer-kiosk" },
            { label: "Set up your pantry", link: "/user-guide/#set-up-the-portal" },
          ],
        },
        {
          label: "Hosting",
          items: [
            { label: "Deployment", slug: "deployment" },
            { label: "Environment variables", slug: "environment-variables" },
          ],
        },
        {
          label: "Development",
          items: [
            { label: "Development setup", slug: "development" },
            { label: "Solution design", slug: "solution-design" },
            { label: "Load testing", slug: "load-testing" },
          ],
        },
      ],
    }),
  ],
});
