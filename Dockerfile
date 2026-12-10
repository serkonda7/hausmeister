# App image. Built and published by CI on tag push (.github/workflows/release-image.yml); the VPS only pulls it.
FROM oven/bun:1.4.5 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build
# sharp loads native binaries at runtime, so it is installed as a real package
# (same pinned version as backend/package.json) instead of being bundled. Copy the
# packages already resolved by the frozen lockfile: no registry lookup, no
# version drift, and no extra network call. The install is isolated, so sharp
# and its dependencies sit next to each other in its store entry (symlinks, hence -L).
RUN mkdir -p /deps/node_modules \
 && cp -rL /app/node_modules/.bun/sharp@*/node_modules/. /deps/node_modules/ \
 && rm -rf /deps/node_modules/.bin /deps/node_modules/@types

FROM oven/bun:1.4.5-slim
WORKDIR /app
# The backend serves everything: its bundle, ops scripts and package.json (for `bun run create-admin-invite`), the migrations, and the built SPA in ./public.
COPY --from=build /app/backend/dist ./dist
COPY --from=build /app/backend/drizzle ./drizzle
COPY --from=build /app/backend/scripts/healthcheck.ts ./scripts/healthcheck.ts
COPY --from=build /app/backend/scripts/create-admin-invite.ts ./scripts/create-admin-invite.ts
COPY --from=build /app/backend/package.json ./package.json
COPY --from=build /app/frontend/dist ./public
COPY --from=build /deps/node_modules ./node_modules
# Smoke test: sharp's platform binaries work in the runtime image.
RUN bun -e 'const s = require("sharp"); await s({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).webp().toBuffer(); console.log("sharp", s.versions.sharp, "ok")'
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 PUBLIC_DIR=/app/public
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["bun", "run", "scripts/healthcheck.ts"]
CMD ["bun", "run", "dist/server.js"]
