import { createDemoAuth, type DemoAuth, type DemoAuthOptions } from "@agent-ready/auth";
import type { DemoAuthEnv, EnvConfig } from "./config.ts";
import { MCP_PATH, type ServerConfig } from "./server.ts";

/**
 * AUTH_MODE=demo (spec 05): start the demo authorization server (apps/auth) on this origin and
 * switch the MCP server to lazy sign-in. Catalogue tools stay public; account tools need a token.
 */
export async function withDemoAuth(
  server: ServerConfig,
  env: DemoAuthEnv,
): Promise<{ server: ServerConfig; demoAuth: DemoAuth }> {
  const demoAuth = await createDemoAuth({
    issuer: env.publicUrl,
    resource: `${env.publicUrl}${MCP_PATH}`,
    ...(env.signingJwk ? { signingKey: env.signingJwk as NonNullable<DemoAuthOptions["signingKey"]> } : {}),
    ...(env.cookieKeys ? { cookieKeys: env.cookieKeys } : {}),
    trustProxy: server.trustProxy === true,
  });
  return {
    demoAuth,
    server: {
      ...server,
      auth: {
        mode: "mixed",
        verifier: demoAuth.verifier,
        challenge: env.challenge,
        resource: { resource: demoAuth.resource, authorizationServer: demoAuth.issuer, scope: demoAuth.scope },
      },
      authServer: demoAuth,
    },
  };
}

/** The ServerConfig main.ts runs: the env config, plus the demo sign-in when AUTH_MODE=demo. */
export async function serverConfig(env: EnvConfig): Promise<ServerConfig> {
  return env.demoAuth ? (await withDemoAuth(env.server, env.demoAuth)).server : env.server;
}
