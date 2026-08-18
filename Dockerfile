# Multi-stage: dev dependencies and the TypeScript toolchain never reach the runner.
FROM node:22-slim AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:22-slim AS runner

WORKDIR /app

# kept with dev deps (not --omit=dev): "docker compose run api npm test" re-runs
# tsc itself, so the TypeScript toolchain must exist in this image too.
COPY package.json package-lock.json ./
RUN npm ci

COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/tsconfig.json ./
COPY --from=builder --chown=node:node /app/src ./src
COPY --from=builder --chown=node:node /app/test ./test

USER node

EXPOSE 3000

CMD ["node", "dist/src/app.js"]
