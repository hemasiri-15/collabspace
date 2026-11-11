FROM node:24-alpine

ENV NODE_ENV=production

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@10.28.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/collaboration/package.json packages/collaboration/package.json

RUN pnpm install --prod --filter @collabspace/server... --frozen-lockfile

COPY --chown=node:node tsconfig.base.json ./
COPY --chown=node:node apps/server/tsconfig.json apps/server/tsconfig.json
COPY --chown=node:node apps/server/src apps/server/src
COPY --chown=node:node apps/server/migrations apps/server/migrations
COPY --chown=node:node packages/shared/src packages/shared/src
COPY --chown=node:node packages/collaboration/src packages/collaboration/src

WORKDIR /workspace/apps/server

USER node

EXPOSE 4000

CMD ["./node_modules/.bin/tsx", "src/index.ts"]
