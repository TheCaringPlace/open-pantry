FROM node:26.13.1-alpine3.23 AS build
WORKDIR /workspace
RUN corepack enable
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile

ARG SERVICE=portal
RUN pnpm build:packages \
  && mkdir -p /workspace/runtime-layout \
  && case "$SERVICE" in \
    portal) \
      pnpm --filter @thecaringplace/open-pantry-portal-api build \
      && pnpm --filter @thecaringplace/open-pantry-portal build \
      && mkdir -p /workspace/runtime-layout/apps/portal-api /workspace/runtime-layout/static \
      && cp -R apps/portal-api/dist /workspace/runtime-layout/apps/portal-api/dist \
      && cp apps/portal-api/package.json /workspace/runtime-layout/apps/portal-api/package.json \
      && cp -R apps/portal-api/node_modules /workspace/runtime-layout/apps/portal-api/node_modules \
      && cp -R apps/portal/dist /workspace/runtime-layout/static/portal ;; \
    tracker) \
      pnpm --filter @thecaringplace/open-pantry-tracker-api build \
      && pnpm --filter @thecaringplace/open-pantry-time-tracker build \
      && mkdir -p /workspace/runtime-layout/apps/tracker-api /workspace/runtime-layout/static \
      && cp -R apps/tracker-api/dist /workspace/runtime-layout/apps/tracker-api/dist \
      && cp apps/tracker-api/package.json /workspace/runtime-layout/apps/tracker-api/package.json \
      && cp -R apps/tracker-api/node_modules /workspace/runtime-layout/apps/tracker-api/node_modules \
      && cp -R apps/time-tracker/dist /workspace/runtime-layout/static/time-tracker ;; \
    *) echo "Unsupported SERVICE value: $SERVICE" >&2; exit 1 ;; \
  esac \
  && mkdir -p /workspace/runtime-layout/packages/api-common /workspace/runtime-layout/packages/contracts /workspace/runtime-layout/packages/persistence \
  && cp -R packages/api-common/dist /workspace/runtime-layout/packages/api-common/dist \
  && cp packages/api-common/package.json /workspace/runtime-layout/packages/api-common/package.json \
  && cp -R packages/api-common/node_modules /workspace/runtime-layout/packages/api-common/node_modules \
  && cp -R packages/contracts/dist /workspace/runtime-layout/packages/contracts/dist \
  && cp packages/contracts/package.json /workspace/runtime-layout/packages/contracts/package.json \
  && cp -R packages/contracts/node_modules /workspace/runtime-layout/packages/contracts/node_modules \
  && cp -R packages/persistence/dist /workspace/runtime-layout/packages/persistence/dist \
  && cp packages/persistence/package.json /workspace/runtime-layout/packages/persistence/package.json \
  && cp -R packages/persistence/node_modules /workspace/runtime-layout/packages/persistence/node_modules

FROM node:26.13.1-alpine3.23
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/runtime-layout ./
RUN mkdir -p /var/lib/pantry/settings && chown -R node:node /var/lib/pantry
USER node
EXPOSE 3000
