FROM node:24.13.0-bookworm-slim@sha256:4660b1ca8b28d6d1906fd644abe34b2ed81d15434d26d845ef0aced307cf4b6f AS node
WORKDIR /app

FROM node AS manifests
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS dependencies
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY tsconfig.base.json ./
COPY apps/ apps/
RUN find apps -type f \( -name '*.ts' -o -name '*.tsx' \) -exec sed -i 's/\r$//' {} + && \
    npm run build && \
    rm apps/api/dist/config.js apps/api/dist/runtime-identity.js apps/api/dist/server.js

FROM dependencies AS prepare
COPY tsconfig.base.json ./
COPY apps/api/ apps/api/
COPY scripts/visitors/ scripts/visitors/
COPY sql/ sql/
USER node
ENTRYPOINT ["node","--import","tsx","scripts/visitors/manage.ts"]

FROM postgres:18.7-bookworm@sha256:d010eedf02d9fddccef1645e12d6ea4154b2b412606e130bc2149740613fcbc0 AS tests
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
COPY --from=dependencies --chown=postgres:postgres /app /app
WORKDIR /app
COPY --chown=postgres:postgres . .
USER postgres
ENTRYPOINT ["sh","containers/test.sh"]

FROM manifests AS production
# El gestor de migraciones solo interviene en la preparación.
RUN npm pkg delete dependencies.node-pg-migrate --workspace apps/api && \
    npm ci --workspace apps/api --omit=dev --ignore-scripts --no-audit --no-fund

FROM node AS web
COPY --from=production /app/node_modules node_modules/
COPY --from=production /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/api/dist apps/api/dist/
COPY --from=build /app/apps/web/dist apps/web/dist/
USER node
CMD ["node","apps/api/dist/visitors/server.js"]
