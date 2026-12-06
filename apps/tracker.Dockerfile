FROM node:26.14.0-trixie-slim AS build
WORKDIR /workspace
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
RUN PNPM_VERSION="$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')" \
  && npm install --global "pnpm@${PNPM_VERSION}"
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    --filter '@thecaringplace/open-pantry' \
    --filter '@thecaringplace/open-pantry-tracker-api...' \
    --filter '@thecaringplace/open-pantry-time-tracker...' \
    --filter '@thecaringplace/open-pantry-client-kiosk...' \
  && pnpm --recursive \
    --filter='@thecaringplace/open-pantry-tracker-api...' \
    --filter='@thecaringplace/open-pantry-time-tracker...' \
    --filter='@thecaringplace/open-pantry-client-kiosk...' \
    run build \
  && mkdir -p /workspace/runtime/apps/tracker-api /workspace/runtime/static/time-tracker /workspace/runtime/static/client-kiosk \
  && pnpm deploy --filter @thecaringplace/open-pantry-tracker-api --prod /workspace/runtime/apps/tracker-api \
  && cp -R apps/time-tracker/dist/. /workspace/runtime/static/time-tracker/ \
  && cp -R apps/client-kiosk/dist/. /workspace/runtime/static/client-kiosk/

FROM node:26.14.0-trixie-slim
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/runtime ./
RUN mkdir -p /var/lib/pantry/settings && chown -R node:node /var/lib/pantry
USER node
EXPOSE 3000
