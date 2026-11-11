FROM node:24-alpine AS build

WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@10.28.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/collaboration/package.json packages/collaboration/package.json

RUN pnpm install --filter @collabspace/web... --frozen-lockfile

COPY tsconfig.base.json ./
COPY apps/web/ apps/web/
COPY packages/shared/src packages/shared/src
COPY packages/collaboration/src packages/collaboration/src

RUN pnpm --filter @collabspace/web build

FROM nginx:alpine

COPY --from=build /workspace/apps/web/dist /usr/share/nginx/html
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
