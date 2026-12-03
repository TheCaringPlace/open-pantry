FROM node:26.13.1-alpine3.23 AS build
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/persistence/package.json packages/persistence/package.json
COPY packages/contracts ./packages/contracts
COPY packages/persistence ./packages/persistence
COPY apps/api ./apps/api
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @thecaringplace/open-pantry-contracts build && pnpm --filter @thecaringplace/open-pantry-persistence build && pnpm --filter @thecaringplace/open-pantry-api build

FROM node:26.13.1-alpine3.23
ENV NODE_ENV=production
WORKDIR /workspace
COPY --from=build /workspace/node_modules ./node_modules
COPY --from=build /workspace/package.json ./package.json
COPY --from=build /workspace/packages/contracts ./packages/contracts
COPY --from=build /workspace/packages/persistence ./packages/persistence
COPY --from=build /workspace/apps/api ./apps/api
RUN mkdir -p /var/lib/pantry/settings && chown -R node:node /var/lib/pantry
USER node
EXPOSE 3000
CMD ["node", "apps/api/dist/start.js"]
