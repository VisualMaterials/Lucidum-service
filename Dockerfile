# Container image for the MCP server (apps/server). Used by Fly.io (fly.toml);
# works with any container host. See docs/deploy.md.
#
# Node 22.18+ runs the TypeScript sources directly (type stripping), so there is
# no compile step. The build stage only bundles the UI resources.

# ---- build: install everything, bundle the ui:// resources ----
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile \
 && pnpm --filter @agent-ready/ui build

# ---- runtime: server and its production dependencies only ----
FROM node:22-slim
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@agent-ready/server..." \
 && rm -rf /root/.cache /root/.local/share/pnpm
COPY --from=build /app/packages/ui/dist ./packages/ui/dist

# Bind on all interfaces inside the container. How to find the client address
# behind the platform's proxy (TRUST_PROXY, CLIENT_IP_HEADER) differs by host,
# so the platform config sets it: see fly.toml.
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8080
EXPOSE 8080
USER node
CMD ["node", "apps/server/src/main.ts"]
