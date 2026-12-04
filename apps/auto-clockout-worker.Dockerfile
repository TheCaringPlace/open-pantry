FROM node:26.14.0-trixie-slim AS build
WORKDIR /workspace
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json turbo.json ./
RUN PNPM_VERSION="$(node -p 'require("./package.json").packageManager.split("@")[1].split("+")[0]')" \
  && npm install --global "pnpm@${PNPM_VERSION}"
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile \
    --filter '@thecaringplace/open-pantry' \
    --filter '@thecaringplace/open-pantry-auto-clockout-worker...' \
  && pnpm --recursive \
    --filter='@thecaringplace/open-pantry-auto-clockout-worker...' \
    run build \
  && mkdir -p /workspace/runtime/apps/auto-clockout-worker \
  && pnpm deploy --filter @thecaringplace/open-pantry-auto-clockout-worker --prod /workspace/runtime/apps/auto-clockout-worker

FROM node:26.14.0-trixie-slim
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/runtime ./
USER node
EXPOSE 3001
