# Container image for the demo: the MCP server (apps/server) serving the storefront's static
# export (apps/storefront/out) from the same origin. Used by Fly.io (fly.toml); works with any
# container host. See docs/deploy.md.
#
# Node 22.18+ runs the TypeScript sources directly (type stripping), so the server has no compile
# step. The build stage bundles the ui:// resources and builds the storefront; the runtime stage
# installs only the server's production dependencies (no Next.js, React, three.js or sharp) and
# copies in the built files. There is no Next.js server at runtime: the site is static files.

# ---- build: install everything, bundle the ui:// resources, export the storefront ----
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @agent-ready/ui build \
 && pnpm --filter @agent-ready/storefront build \
 && pnpm --filter @agent-ready/boutique build

# ---- runtime: server and its production dependencies only ----
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@agent-ready/server..." \
 && rm -rf /root/.cache /root/.local/share/pnpm
COPY --from=build /app/packages/ui/dist ./packages/ui/dist
COPY --from=build /app/apps/storefront/out ./apps/storefront/out
# The Sorrel & Fig storefront, served under /s/sorrel-and-fig/ (apps/server/src/main.ts finds it here).
COPY --from=build /app/apps/boutique/out ./apps/boutique/out

# Bind on all interfaces inside the container. How to find the client address
# behind the platform's proxy (TRUST_PROXY, CLIENT_IP_HEADER) differs by host,
# so the platform config sets it: see fly.toml.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080 \
    SITE_DIR=/app/apps/storefront/out
EXPOSE 8080
# Starts as root only to hand a mounted /data volume (the console's switch state, see fly.toml) to
# the node user, then runs the server as node. Fly mounts volumes owned by root.
CMD ["sh", "apps/server/start.sh"]
