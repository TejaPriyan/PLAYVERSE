FROM node:22-bookworm-slim

WORKDIR /app

# Native build deps for better-sqlite3 if prebuild unavailable
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared-types/package.json packages/shared-types/package.json
COPY packages/game-protocol/package.json packages/game-protocol/package.json
COPY packages/game-registry/package.json packages/game-registry/package.json
COPY apps/game-server/package.json apps/game-server/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm ci

COPY packages ./packages
COPY apps ./apps
COPY scripts ./scripts
COPY data/.gitkeep ./data/.gitkeep

RUN npm run build

ENV NODE_ENV=production
ENV GAME_SERVER_HOST=127.0.0.1
ENV GAME_SERVER_PORT=4000
ENV SQLITE_DB_PATH=/app/data/playverse.db

EXPOSE 3000

CMD ["node", "scripts/run-all.mjs", "start"]
