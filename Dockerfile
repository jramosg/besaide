# Base with pnpm and the manifests; every dependency layer keys off these.
FROM node:26.13.1-alpine AS base
ENV ASTRO_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.18.0
WORKDIR /app
# Copy only lock files first (cache dependencies separately)
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./

# Runtime dependencies only. Built in parallel with the full install and
# reused by the runner, so dev tooling never ships in the image.
# pnpm-workspace.yaml lists the install scripts pnpm may run.
FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod

# Build stage
FROM base AS builder
RUN pnpm install --frozen-lockfile

# Copy source code (invalidates cache only if source changes)
COPY . .

# Build the application. Type checking (`astro check`) already runs in the
# Code Quality Checks workflow, so skip it here.
RUN pnpm exec astro build

# Production stage
FROM node:26.13.1-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV ASTRO_TELEMETRY_DISABLED=1

# Copy built application
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./

EXPOSE 1234

USER node

CMD ["node", "/app/dist/server/entry.mjs"]
