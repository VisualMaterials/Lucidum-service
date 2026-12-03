import type { NextConfig } from "next";

// Static export: every page is pre-rendered from the catalogue at build time and served by
// apps/server from the same origin as /mcp. No Next.js server runs in production (spec 06).
const config: NextConfig = {
  output: "export",
  // Tests only: the hostile-catalogue test builds into its own directory (see test/hostile.test.ts).
  ...(process.env.STOREFRONT_DIST ? { distDir: process.env.STOREFRONT_DIST } : {}),
  trailingSlash: false,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@agent-ready/catalog-core", "@agent-ready/contracts", "@agent-ready/server"],
  // Type-checking runs separately with the repo's TypeScript (`pnpm typecheck`).
  typescript: { ignoreBuildErrors: true },
};

export default config;
