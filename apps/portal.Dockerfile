FROM node:26.15.0-trixie-slim AS build
WORKDIR /workspace
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
RUN PNPM_VERSION="$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')" \
  && npm install --global "pnpm@${PNPM_VERSION}"
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    --filter '@thecaringplace/open-pantry' \
    --filter '@thecaringplace/open-pantry-portal-api...' \
    --filter '@thecaringplace/open-pantry-portal...' \
  && pnpm --recursive \
    --filter='@thecaringplace/open-pantry-portal-api...' \
    --filter='@thecaringplace/open-pantry-portal...' \
    run build \
  && mkdir -p /workspace/runtime/apps/portal-api /workspace/runtime/static/portal \
  && pnpm deploy --filter @thecaringplace/open-pantry-portal-api --prod /workspace/runtime/apps/portal-api \
  && cp -R apps/portal/dist/. /workspace/runtime/static/portal/

FROM node:26.15.0-trixie-slim
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/runtime ./
RUN mkdir -p /var/lib/pantry/attachments && chown -R node:node /var/lib/pantry
USER node
EXPOSE 3000
