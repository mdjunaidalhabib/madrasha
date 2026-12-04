# syntax=docker/dockerfile:1
# BuildKit syntax: lets npm keep its download cache between builds
# (--mount=type=cache) even when a layer has to be rebuilt.

# ---------- build stage ----------
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
COPY scripts/build.js ./scripts/build.js
# Fast esbuild transpile (~3s). Types are checked in CI, not here.
RUN npm run build
# Drop dev deps here and reuse this node_modules in production, instead of a
# second full `npm ci`. Generate the Prisma client after pruning so it's present.
RUN npm prune --omit=dev && npx prisma generate

# ---------- production stage ----------
# Debian (not Alpine) for both stages - the PDF export feature launches a
# real Chromium via Playwright, and Playwright's Chromium build needs glibc
# (doesn't run reliably on Alpine's musl libc). Both stages must share the
# same OS/libc family since this stage copies the build stage's Prisma engine.
FROM node:20-bookworm-slim AS production
WORKDIR /app

# Chromium + its OS packages (~500-700MB). This is the slowest step, so it
# comes FIRST and depends only on the Playwright version: it stays cached
# across code and package.json changes. Keep this in sync with package.json
# (the check further down fails the build if they drift apart).
ARG PLAYWRIGHT_VERSION=1.62.1
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN npx -y playwright@${PLAYWRIGHT_VERSION} install --with-deps chromium \
    && rm -rf /root/.npm /var/lib/apt/lists/*

ENV NODE_ENV=production
COPY package*.json ./
COPY --from=build /app/node_modules ./node_modules
RUN node -e "const v=require('playwright/package.json').version;if(v!=='${PLAYWRIGHT_VERSION}'){console.error('Playwright '+v+' in package.json, but Dockerfile PLAYWRIGHT_VERSION=${PLAYWRIGHT_VERSION}. Update the ARG.');process.exit(1)}"
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist
EXPOSE 5000
CMD ["node", "dist/core/server.js"]
