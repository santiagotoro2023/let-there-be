# syntax=docker/dockerfile:1
# Built from the root of the repository: docker build -f deploy/Dockerfile .

FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
WORKDIR /app

FROM base AS tools
RUN npm install --global pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# The pages are the same for every processor, so they are built once, on the one that builds.
FROM --platform=$BUILDPLATFORM base AS pages
RUN npm install --global pnpm@12.31.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile --filter @let-there-be/web...
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN pnpm build

FROM tools AS server
RUN pnpm install --frozen-lockfile --prod --filter @let-there-be/server...
COPY packages packages
COPY apps/server apps/server
# What only builds or tests this app has no business on somebody's machine.
RUN find apps packages -path '*/node_modules' -prune -o -name '*.test.ts' -exec rm {} + \
  && rm -r apps/server/src/testing apps/server/src/dev.ts

# The program for other machines. It is the same for both kinds of processors that build it.
FROM --platform=$BUILDPLATFORM golang:1.27.5-trixie@sha256:9e90ede802d84ae4c908cea5ebd9751386bd5c925d94e51c45b38844341e4e50 AS agent
WORKDIR /agent
COPY agent/go.mod agent/*.go ./
COPY package.json /
RUN version=$(sed -nE 's/^  "version": "([^"]+)".*/\1/p' /package.json) \
  && for arch in amd64 arm64; do \
    CGO_ENABLED=0 GOARCH=$arch go build -trimpath -ldflags "-s -w -X main.version=$version" \
      -o "dist/let-there-be-agent-$arch" . || exit 1; \
  done

FROM base
# For the certificate of port 8443, and to set up a machine that we have made.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends openssl openssh-client \
  && rm -rf /var/lib/apt/lists/* \
  # Neither is needed to run it, and what is not there cannot be used against it.
  && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
  # ssh wants to know who runs it.
  && useradd --uid 10001 --user-group --no-create-home --home-dir /tmp --shell /usr/sbin/nologin let-there-be \
  && mkdir -m 700 /data /backup /updates \
  && chown 10001:10001 /data /backup
COPY LICENSE THIRD-PARTY-LICENSES package.json ./
COPY deploy deploy
COPY --from=agent /agent/dist agent/dist
COPY --from=server /app/node_modules node_modules
COPY --from=server /app/packages packages
COPY --from=server /app/apps/server apps/server
COPY --from=pages /app/apps/web/dist apps/web/dist
LABEL org.opencontainers.image.source=https://github.com/santiagotoro2023/let-there-be \
  org.opencontainers.image.licenses=MIT
ENV NODE_ENV=production \
  LET_THERE_BE_MASTER_KEY_FILE=/run/secrets/master.key \
  LET_THERE_BE_BACKUP_DIR=/backup
# Nobody on the machine has this number, so nobody there can read the data by chance.
USER 10001:10001
EXPOSE 8443
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --start-interval=1s --retries=3 \
  CMD ["node", "apps/server/src/health.ts"]
ENTRYPOINT ["node", "apps/server/src/main.ts"]
