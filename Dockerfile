FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --no-audit --no-fund
COPY . .
RUN npm test && npm run build

FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS evaluator-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --omit=dev --no-audit --no-fund

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS evaluator
WORKDIR /app
ENV NODE_ENV=production
COPY --from=evaluator-deps --chown=65532:65532 /app/node_modules ./node_modules
COPY --from=build --chown=65532:65532 /app/evaluator ./evaluator
COPY --from=build --chown=65532:65532 /app/server/storage.js ./server/storage.js
COPY --from=build --chown=65532:65532 /app/server/metricsStorage.js ./server/metricsStorage.js
COPY --from=build --chown=65532:65532 /app/server/classificationStorage.js ./server/classificationStorage.js
COPY --from=build --chown=65532:65532 /app/package.json ./
USER 65532:65532
CMD ["evaluator/index.ts"]

FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe AS runtime
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 STATIC_DIR=/app/dist
COPY --from=build --chown=65532:65532 /app/dist ./dist
COPY --from=build --chown=65532:65532 /app/server ./server
COPY --from=build --chown=65532:65532 /app/src/domain ./src/domain
COPY --from=build --chown=65532:65532 /app/package.json ./
USER 65532:65532
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/nodejs/bin/node", "--max-old-space-size=64", "-e", "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["server/index.js"]
