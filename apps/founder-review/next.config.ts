import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@boldcap/domain", "@boldcap/ingestion", "@boldcap/research", "@boldcap/scout"],
  serverExternalPackages: ["miniflare", "pdf-parse"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
