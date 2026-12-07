# Realtime server image. Build context is the repo root (see railway.json).
FROM node:22-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile --filter server
COPY server/tsconfig.json server/
COPY server/src server/src
RUN pnpm --filter server build && pnpm --filter server deploy --prod --legacy /out

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    DB_PATH=/tmp/crowdplay.db
COPY --from=build /out .
EXPOSE 8787
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
