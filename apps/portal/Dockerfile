# syntax=docker/dockerfile:1.7
# Karam airline portal. Build from the repository root:
#
#   docker build -f apps/portal/Dockerfile \
#     --build-arg API_REWRITE_TARGET=http://api.karam.internal:3001 -t karam-portal .
#
# API_REWRITE_TARGET is where the app forwards /v1/* to. Next.js reads it while it builds and
# bakes it into the image, so setting it only when the container starts has no effect. Build one
# image per environment, or give the API the same internal address everywhere.

FROM node:20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate
WORKDIR /app

FROM base AS build
ARG API_REWRITE_TARGET=http://localhost:3001
ENV API_REWRITE_TARGET=$API_REWRITE_TARGET
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
# The app, the packages it uses, and the root tools (TypeScript and ESLint) that `next build` runs.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir /pnpm/store --ignore-scripts \
  --filter "@knazawy/portal..." --filter "knazawy-portal"
RUN pnpm --filter @knazawy/shared build && pnpm --filter @knazawy/portal build

FROM base AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app/apps/portal
EXPOSE 3002
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3002"]
