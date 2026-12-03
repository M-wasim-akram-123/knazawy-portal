# syntax=docker/dockerfile:1.7
# Karam API. Build from the repository root:
#
#   docker build -f packages/api/Dockerfile -t karam-api .
#
# Run the API:            docker run --env-file api.env -p 3001:3001 karam-api
# Run the migrations:     docker run --env-file api.env karam-api sh -c \
#                           "cd packages/api && node_modules/.bin/prisma migrate deploy"
#
# The API needs DATABASE_URL, JWT_ACCESS_SECRET (32+ characters), WEB_BASE_URL, PORTAL_BASE_URL,
# and either BILL_STORAGE_BUCKET (S3) or BILL_STORAGE_DIR. It refuses to start without them.
# The Prisma CLI stays in the image on purpose: the migration task runs from the same image.

FROM node:20-bookworm-slim AS base
# Prisma looks for OpenSSL when it starts. Debian slim does not ship it.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@10.34.5 --activate
WORKDIR /app

FROM base AS build
COPY . .
# The API and what it depends on (the shared package). Install runs `prisma generate`.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
  pnpm install --frozen-lockfile --store-dir /pnpm/store --filter "@knazawy/api..."
RUN pnpm --filter @knazawy/shared build && pnpm --filter @knazawy/api build
# Fetch the migration engine now, so a migration task in a private subnet needs no internet.
RUN cd packages/api && node_modules/.bin/prisma --version

FROM base AS runtime
ENV NODE_ENV=production
ENV PORT_API=3001
COPY --from=build --chown=node:node /app /app
USER node
WORKDIR /app
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT_API||3001)+'/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "packages/api/dist/main.js"]
