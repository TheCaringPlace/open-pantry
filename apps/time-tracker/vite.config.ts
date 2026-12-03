import { defineConfig } from "vite";
import { preact } from "@preact/preset-vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "/time-tracker/",
  plugins: [preact(), tailwindcss()],
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:3001" } },
  },
});
