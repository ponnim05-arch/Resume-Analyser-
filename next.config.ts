import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page is user-specific, so the app uses conventional dynamic
  // rendering instead of Cache Components / Partial Prerendering.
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
