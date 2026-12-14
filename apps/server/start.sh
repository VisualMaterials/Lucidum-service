#!/bin/sh
# Container entrypoint (see Dockerfile). Fly mounts volumes owned by root, so when started as root
# this hands /data (the console's switch state) to the node user, then runs the server as node.
set -e
if [ "$(id -u)" = 0 ]; then
  if [ -d /data ]; then chown node:node /data; fi
  exec setpriv --reuid=node --regid=node --init-groups node apps/server/src/main.ts
fi
exec node apps/server/src/main.ts
