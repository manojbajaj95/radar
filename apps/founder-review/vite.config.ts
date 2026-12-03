import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import vinext from "vinext";

export default defineConfig({
  resolve: {
    alias: {
      "@/lib/server/radar-d1": fileURLToPath(new URL("./cloudflare/radar-d1.ts", import.meta.url)),
    },
  },
  plugins: [
    vinext(),
    tailwindcss(),
    cloudflare({
      configPath: "./wrangler.app.jsonc",
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
    }),
  ],
});
