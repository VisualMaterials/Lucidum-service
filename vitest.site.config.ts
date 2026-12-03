import { defineConfig } from "vitest/config";

// The storefront's browser tests run against a build, so they're a separate suite:
//   pnpm --filter @agent-ready/storefront build && pnpm test:site
export default defineConfig({
  test: {
    include: ["apps/storefront/test/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 240_000,
  },
});
