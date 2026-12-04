import { loadAcpFeed, loadCatalog, loadShopifyExport } from "@agent-ready/catalog-core";
import { BASKET_SECRET_MIN_LENGTH } from "./basket-token.ts";
import type { ServerConfig } from "./server.ts";
import { fixedClock } from "./tools.ts";

/**
 * Environment variables read by `pnpm dev` (src/main.ts). BASKET_SECRET is the
 * only secret: set it with the host's secret store (e.g. `fly secrets set`), never
 * in fly.toml. An OAuth deployment would add its own verifier config.
 *
 * | Variable                   | Default     | Meaning                                                       |
 * | -------------------------- | ----------- | ------------------------------------------------------------- |
 * | PORT                       | 3000        | HTTP port                                                     |
 * | HOST                       | 127.0.0.1   | Bind address. Use 0.0.0.0 in a container                      |
 * | AUTH_MODE                  | none        | `none` or `oauth`. `oauth` needs a TokenVerifier in code      |
 * | RATE_LIMIT_CAPACITY        | 30          | Token bucket size per client                                  |
 * | RATE_LIMIT_REFILL_PER_SEC  | 1           | Tokens refilled per second                                    |
 * | RATE_LIMIT_DISABLED        | false       | `true` turns the limiter off                                  |
 * | TRUST_PROXY                | false       | `true` keys clients by the rightmost X-Forwarded-For entry    |
 * | CLIENT_IP_HEADER           | (none)      | With TRUST_PROXY: read the client IP from this header instead |
 * | SITE_DIR                   | (none)      | Serve the storefront's static export from this directory      |
 * | SITE_RATE_LIMIT_DISABLED   | false       | `true` turns the storefront's limiter off                     |
 * |                            |             | (Fly.io: `fly-client-ip`; its X-Forwarded-For ends in the app IP) |
 * | CATALOG_FORMAT             | native      | `native`, `acp` or `shopify`                                  |
 * | CATALOG_PATH               | fixture     | Catalogue file (JSON, ACP JSONL, or Shopify CSV)              |
 * | CATALOG_STORE_PATH         | (none)      | Store sidecar JSON, required for `acp` and `shopify`          |
 * | BASKET_SECRET              | (random)    | Signs basket handles; at least 32 characters. Unset: a random |
 * |                            |             | secret per process, so baskets break on restart               |
 * | STOREFRONT_ORIGIN          | (none)      | Another origin allowed to read /api/basket (local storefront  |
 * |                            |             | dev server, e.g. http://localhost:3001)                       |
 * | CLOCK_FIXED                | (none)      | ISO instant, e.g. 2026-12-07T10:00:00Z. Pins the clock for    |
 * |                            |             | delivery dates and honours `order_date`. Tests and evals only |
 */
export interface EnvConfig {
  port: number;
  /** False when BASKET_SECRET is unset and baskets use a per-process random secret. */
  basketSecretSet: boolean;
  host: string;
  server: ServerConfig;
}

const num = (v: string | undefined, name: string, fallback: number): number => {
  if (v === undefined || v === "") return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number`);
  return n;
};

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): EnvConfig {
  const authMode = env.AUTH_MODE ?? "none";
  if (authMode === "oauth") {
    throw new Error(
      "AUTH_MODE=oauth is an interface stub: pass a TokenVerifier to createServer({ auth }) in code. " +
        "No OAuth provider ships with this server.",
    );
  }
  if (authMode !== "none") throw new Error(`AUTH_MODE must be 'none' or 'oauth', got '${authMode}'`);

  const format = env.CATALOG_FORMAT ?? "native";
  const path = env.CATALOG_PATH;
  const storePath = env.CATALOG_STORE_PATH;
  const needStore = (): string => {
    if (!path || !storePath) throw new Error(`CATALOG_FORMAT=${format} needs CATALOG_PATH and CATALOG_STORE_PATH`);
    return storePath;
  };
  let catalog: ServerConfig["catalog"];
  if (format === "native") catalog = path ? loadCatalog(path) : loadCatalog();
  else if (format === "acp") catalog = loadAcpFeed(path ?? "", needStore());
  else if (format === "shopify") catalog = loadShopifyExport(path ?? "", needStore());
  else throw new Error(`CATALOG_FORMAT must be native, acp or shopify, got '${format}'`);

  const basketSecret = env.BASKET_SECRET || undefined;
  if (basketSecret !== undefined && basketSecret.length < BASKET_SECRET_MIN_LENGTH) {
    throw new Error(`BASKET_SECRET must be at least ${BASKET_SECRET_MIN_LENGTH} characters`);
  }
  const storefrontOrigin = env.STOREFRONT_ORIGIN || undefined;
  if (storefrontOrigin !== undefined && new URL(storefrontOrigin).origin !== storefrontOrigin) {
    throw new Error("STOREFRONT_ORIGIN must be an origin such as http://localhost:3001, with no path");
  }

  return {
    port: num(env.PORT, "PORT", 3000),
    basketSecretSet: basketSecret !== undefined,
    host: env.HOST ?? "127.0.0.1",
    server: {
      catalog,
      auth: { mode: "none" },
      ...(env.CLOCK_FIXED ? { clock: fixedClock(env.CLOCK_FIXED) } : {}),
      trustProxy: env.TRUST_PROXY === "true",
      basket: {
        ...(basketSecret ? { secret: basketSecret } : {}),
        ...(storefrontOrigin ? { allowedOrigin: storefrontOrigin } : {}),
      },
      ...(env.CLIENT_IP_HEADER ? { clientIpHeader: env.CLIENT_IP_HEADER } : {}),
      ...(env.SITE_DIR
        ? {
            site: {
              root: env.SITE_DIR,
              ...(env.SITE_RATE_LIMIT_DISABLED === "true" ? { rateLimit: false as const } : {}),
            },
          }
        : {}),
      rateLimit:
        env.RATE_LIMIT_DISABLED === "true"
          ? false
          : {
              capacity: num(env.RATE_LIMIT_CAPACITY, "RATE_LIMIT_CAPACITY", 30),
              refillPerSecond: num(env.RATE_LIMIT_REFILL_PER_SEC, "RATE_LIMIT_REFILL_PER_SEC", 1),
            },
    },
  };
}
