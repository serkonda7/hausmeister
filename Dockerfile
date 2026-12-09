# App image. Built and published by CI on tag push (.github/workflows/release-image.yml); the VPS only pulls it.
FROM oven/bun:1.4.5 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build
# sharp loads native binaries at runtime, so it is installed as a real package
# (same pinned version as package.json) instead of being bundled. Copy the
# packages already resolved by the frozen lockfile: no registry lookup, no
# version drift, and no extra network call.
RUN mkdir -p /deps/node_modules/@img \
 && cp -a /app/node_modules/sharp /app/node_modules/detect-libc /app/node_modules/semver /deps/node_modules/ \
 && cp -a /app/node_modules/@img/. /deps/node_modules/@img/

FROM oven/bun:1.4.5-slim
WORKDIR /app
COPY --from=build /app/.output ./.output
COPY --from=build /app/drizzle ./drizzle
COPY --from=build /deps/node_modules ./node_modules
COPY --from=build /app/scripts/healthcheck.ts ./scripts/healthcheck.ts
COPY --from=build /app/scripts/create-admin-invite.ts ./scripts/create-admin-invite.ts
COPY --from=build /app/package.json ./package.json
# Smoke test: sharp's platform binaries work in the runtime image.
RUN bun -e 'const s = require("sharp"); await s({ create: { width: 2, height: 2, channels: 3, background: "#fff" } }).webp().toBuffer(); console.log("sharp", s.versions.sharp, "ok")'
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0
USER bun
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["bun", "run", "scripts/healthcheck.ts"]
CMD ["bun", "run", ".output/server/index.mjs"]
