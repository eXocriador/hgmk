# syntax=docker/dockerfile:1
# hgmk: one Node process serving the API and the built SPA. Stages: base (pnpm fetch from the lockfile), build
# (api lint + typecheck + test + bundle), web (lint + typecheck + test + build + notices), prod-deps, runtime.
# Plain public registry, no build secrets: `docker build .` works on a clean machine. Every image is pinned by its
# multi-arch digest; Dependabot moves the pins. The database tests need Postgres and skip here; CI runs them.

FROM amacneil/dbmate:2.38.2@sha256:fb4fe7cabfe98cf864d63ce083867f3c303a8c1a022fcd69081439425706e909 AS dbmate

FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
# corepack takes the pnpm version (and its hash) from `packageManager` in package.json.
RUN corepack enable
WORKDIR /repo
# Only the lockfile: `pnpm fetch` fills the store from it, so this layer survives any code change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

FROM base AS build
COPY tsconfig.base.json .oxlintrc.json ./
COPY packages ./packages
COPY apps/api ./apps/api
# The other workspace's manifest only, so `--frozen-lockfile` sees every importer of the lockfile.
COPY apps/web/package.json ./apps/web/package.json
RUN pnpm install --offline --frozen-lockfile --filter "@hgmk/api..." --filter "{.}"
# typecheck is its own gate: esbuild strips types without checking them.
RUN pnpm run lint apps/api packages \
 && pnpm --filter @hgmk/api run typecheck \
 && pnpm --filter @hgmk/api run test
RUN pnpm --filter @hgmk/api run build

# The SPA, served by the same process. Its own stage, so neither side pays for the other's tools; it runs only
# because the runtime copies from it.
FROM base AS web
COPY tsconfig.base.json .oxlintrc.json ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/api/package.json ./apps/api/package.json
COPY scripts ./scripts
RUN pnpm install --offline --frozen-lockfile --filter "@hgmk/web..." --filter "{.}"
# Lint (every jsx-a11y rule), typecheck, the palette contrast test, then the build with its entry JS budget.
RUN pnpm run lint apps/web \
 && pnpm --filter @hgmk/web run typecheck \
 && pnpm --filter @hgmk/web run test \
 && pnpm --filter @hgmk/web run build
# Licence texts of every package the SPA ships, the adapted game engine's licence and the font licence.
RUN pnpm --filter @hgmk/web licenses list --prod --json > /tmp/licenses.json \
 && node scripts/notices.mjs /tmp/licenses.json apps/web/dist/third-party-licenses.txt \
      apps/web/third-party-extra.txt apps/web/public/fonts/OFL.txt

# Production dependencies of the API only. `pnpm fetch` above also filled the virtual store in node_modules, and
# `install --prod` does not prune it, so node_modules starts empty; the store stays and serves `--offline`.
FROM base AS prod-deps
COPY packages ./packages
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN rm -rf node_modules \
 && pnpm install --offline --frozen-lockfile --prod --filter @hgmk/api

FROM node:24-trixie-slim@sha256:83079001d4ca6bf276035aa1c7b819b9542fc87a858a4fdc52ccc014bbf92143 AS runtime
# OS fixes published after the pinned digest; the next digest bump carries them anyway.
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /repo/apps/api
COPY --from=prod-deps /repo/node_modules /repo/node_modules
COPY --from=prod-deps /repo/apps/api/node_modules ./node_modules
# `type: module` from the manifest, or Node would read the bundle as CommonJS.
COPY apps/api/package.json ./
COPY --from=build /repo/apps/api/dist ./dist
# The service finds the SPA next to its own dist (`../../web/dist`).
COPY --from=web /repo/apps/web/dist /repo/apps/web/dist
# dbmate applies db/migrations before the service starts (compose's `migrate` service, or by hand), from this
# working directory, so schema and code always come from the same commit.
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY apps/api/db/migrations ./db/migrations
COPY LICENSE NOTICE /repo/
# The runtime needs neither npm nor corepack.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
# Uploads and the map tile cache live here (a volume in compose). The code stays root-owned and read-only.
RUN mkdir -p /app/data && chown node:node /app/data
# Last, so a new version does not invalidate the install and the gates above.
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION}
USER node
EXPOSE 3000
# The slim image has neither wget nor curl; node has fetch.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --start-interval=2s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/health/live').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
# The bundle with source maps, so stack traces point at the .ts lines.
CMD ["node", "--enable-source-maps", "dist/index.js"]
