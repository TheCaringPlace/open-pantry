FROM node:22.14.0-alpine3.21 AS build
WORKDIR /workspace
RUN corepack enable
COPY .npmrc package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
ARG APP_PACKAGE
ARG APP_PATH
RUN pnpm --filter @thecaringplace/open-pantry-contracts build \
  && pnpm --filter @thecaringplace/open-pantry-api-client build \
  && pnpm --filter @thecaringplace/open-pantry-ui build \
  && pnpm --filter "${APP_PACKAGE}" build

FROM nginx:1.27-alpine
COPY apps/nginx/nginx.conf /etc/nginx/nginx.conf
ARG NGINX_CONF
COPY ${NGINX_CONF} /etc/nginx/conf.d/default.conf
ARG APP_PATH
COPY --from=build /workspace/${APP_PATH}/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=5s --retries=5 --start-period=10s \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
