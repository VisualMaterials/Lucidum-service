import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts", "tests/**/*.test.ts"],
    // The storefront's tests need a build; they run as `pnpm test:site` (vitest.site.config.ts).
    exclude: ["**/node_modules/**", "apps/storefront/test/**"],
  },
});
