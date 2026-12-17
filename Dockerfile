
FROM node:22-bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

RUN npm install -g pnpm@10.34.5

ENV NEXT_TELEMETRY_DISABLED=1
ENV API_REWRITE_TARGET=http://api:3001
ENV NODE_OPTIONS=--max-old-space-size=768

COPY . .

RUN pnpm install --frozen-lockfile

RUN pnpm --filter @knazawy/shared build

RUN pnpm --filter @knazawy/api build

RUN pnpm --filter @knazawy/web build

RUN pnpm --filter @knazawy/portal build

EXPOSE 3000 3001 3002

CMD ["pnpm", "--filter", "@knazawy/api", "start"]
