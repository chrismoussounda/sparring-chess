FROM node:24-bookworm-slim AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN npm install -g pnpm@10.28.0
WORKDIR /app

FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build \
  && pnpm --filter @sparring/api deploy --prod --legacy /out/api \
  && pnpm --filter @sparring/worker deploy --prod --legacy /out/worker

FROM debian:bookworm-slim AS stockfish
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends ca-certificates curl > /dev/null
COPY infra/scripts/download-engines.sh /build/infra/scripts/
RUN bash /build/infra/scripts/download-engines.sh

FROM node:24-bookworm-slim AS server
ENV NODE_ENV=production STOCKFISH_PATH=/app/stockfish SYZYGY_PATH=/syzygy
WORKDIR /app
COPY --from=stockfish /build/.engines/stockfish ./stockfish
USER node

FROM server AS api
COPY --from=build /out/api/package.json ./
COPY --from=build /out/api/node_modules ./node_modules
COPY --from=build /out/api/dist ./dist
EXPOSE 3000
CMD ["node", "dist/server.js"]

FROM server AS worker
COPY --from=build /out/worker/package.json ./
COPY --from=build /out/worker/node_modules ./node_modules
COPY --from=build /out/worker/dist ./dist
CMD ["node", "dist/index.js"]

FROM build AS migrate
CMD ["pnpm", "--filter", "@sparring/db", "migrate"]

FROM caddy:2-alpine AS web
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
