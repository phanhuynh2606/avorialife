# Build chung 1 image cho api, realtime, worker và prisma migrate để tiết kiệm dung lượng pull trên VPS
FROM node:24-alpine AS base
RUN apk add --no-cache openssl && npm install -g pnpm@11.17.0
WORKDIR /app

FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/realtime/package.json apps/realtime/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY packages/assets-manifest/package.json packages/assets-manifest/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/domain/package.json packages/domain/
COPY packages/game-client/package.json packages/game-client/
COPY packages/game-config/package.json packages/game-config/
COPY packages/shared/package.json packages/shared/

RUN pnpm install --frozen-lockfile --filter @avoria/api... --filter @avoria/realtime... --filter @avoria/worker...

COPY packages/database/prisma packages/database/prisma
RUN pnpm --filter @avoria/database exec prisma generate

COPY packages/shared packages/shared
COPY packages/contracts packages/contracts
COPY packages/game-config packages/game-config
COPY packages/domain packages/domain
COPY packages/database packages/database
COPY apps/api apps/api
COPY apps/realtime apps/realtime
COPY apps/worker apps/worker

RUN pnpm --filter @avoria/api... --filter @avoria/realtime... --filter @avoria/worker... run build

FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/realtime/package.json apps/realtime/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY apps/admin/package.json apps/admin/
COPY packages/assets-manifest/package.json packages/assets-manifest/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/domain/package.json packages/domain/
COPY packages/game-client/package.json packages/game-client/
COPY packages/game-config/package.json packages/game-config/
COPY packages/shared/package.json packages/shared/

RUN pnpm install --frozen-lockfile --prod --filter @avoria/api... --filter @avoria/realtime... --filter @avoria/worker... \
  && rm -rf apps/web apps/admin packages/game-client packages/assets-manifest

FROM node:24-alpine AS runner
# Prisma engine và healthcheck wget trong compose cần openssl
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps --chown=node:node /app /app
COPY --from=builder --chown=node:node /app/packages/database/prisma ./packages/database/prisma

# Cài prisma CLI khớp đúng version @prisma/client trong lockfile để chạy prisma generate + migrate deploy trên VPS
RUN PRISMA_VER="$(node -p "require('./packages/database/node_modules/@prisma/client/package.json').version")" \
  && npm install -g "prisma@${PRISMA_VER}" \
  && cd packages/database && prisma generate \
  && chown -R node:node /app/node_modules

# Copy dist cuối cùng để mỗi lần sửa code TS chỉ tải lại layer vài MB
COPY --from=builder --chown=node:node /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=node:node /app/packages/contracts/dist ./packages/contracts/dist
COPY --from=builder --chown=node:node /app/packages/game-config/dist ./packages/game-config/dist
COPY --from=builder --chown=node:node /app/packages/domain/dist ./packages/domain/dist
COPY --from=builder --chown=node:node /app/packages/database/dist ./packages/database/dist
COPY --from=builder --chown=node:node /app/apps/api/dist ./apps/api/dist
COPY --from=builder --chown=node:node /app/apps/realtime/dist ./apps/realtime/dist
COPY --from=builder --chown=node:node /app/apps/worker/dist ./apps/worker/dist

USER node
EXPOSE 4000 4001
CMD ["node", "apps/api/dist/main.js"]
