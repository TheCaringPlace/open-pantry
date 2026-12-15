FROM node:26.15.0-trixie-slim AS build
WORKDIR /workspace
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
RUN PNPM_VERSION="$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')" \
  && npm install --global "pnpm@${PNPM_VERSION}"
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    --filter '@thecaringplace/open-pantry' \
    --filter '@thecaringplace/open-pantry-initializer...' \
  && pnpm --recursive \
    --filter='@thecaringplace/open-pantry-initializer...' \
    run build \
  && mkdir -p /workspace/runtime/apps/initializer \
  && pnpm deploy --filter @thecaringplace/open-pantry-initializer --prod /workspace/runtime/apps/initializer

FROM node:26.15.0-trixie-slim
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/runtime ./
RUN mkdir -p /var/lib/pantry/settings && chown -R node:node /var/lib/pantry
USER node
