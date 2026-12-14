import type { NextConfig } from "next";

// Sorrel & Fig storefront (specs/sites/sorrel-and-fig.md, section 8). Static export served by apps/server
// under /s/sorrel-and-fig/, same origin as the site's /mcp. No Next.js server runs in production.
const basePath = process.env.BOUTIQUE_BASE_PATH ?? "/s/sorrel-and-fig";

const config: NextConfig = {
  output: "export",
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  trailingSlash: false,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@agent-ready/catalog-core", "@agent-ready/contracts"],
  // Type-checking runs separately with the repo's TypeScript (`pnpm typecheck`).
  typescript: { ignoreBuildErrors: true },
};

export default config;
