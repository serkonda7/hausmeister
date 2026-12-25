# App image. Built and published by CI on tag push (.github/workflows/release-image.yml); the VPS only pulls it.
FROM oven/bun:1.5.0 AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY packages/shared/package.json packages/shared/
COPY ocr/package.json ocr/
RUN bun install --frozen-lockfile

FROM dependencies AS shared
COPY tsconfig.json ./
COPY packages/shared/ packages/shared/
RUN bun run --cwd packages/shared gen

# BuildKit can build and cache the two workspaces independently.
FROM shared AS frontend
COPY frontend/ frontend/
RUN bun run --cwd frontend build

FROM shared AS backend
COPY backend/ark.json backend/bunfig.toml backend/tsconfig.json backend/
COPY backend/scripts/ backend/scripts/
COPY backend/src/ backend/src/
# Writes dist/hausmeister and, beside it, sharp's native libraries (dist/node_modules/@img).
RUN bun run --cwd backend build && backend/dist/hausmeister selftest

# The snapshots are for drizzle-kit only: half a megabyte more with every few migrations.
FROM dependencies AS migrations
COPY backend/drizzle/ /drizzle/
RUN rm /drizzle/meta/*_snapshot.json

# No bun and no shell: the executable carries the runtime. glibc and libstdc++ come
# from the base image (the executable and sharp's prebuilt libvips link against them).
FROM gcr.io/distroless/cc-debian13
WORKDIR /app
# The executable serves everything: the API, the migrations in ./drizzle (found from the working directory) and the built SPA in ./public.
# Not embedded in the executable: they would have to be unpacked to /tmp, which is mounted noexec.
COPY --from=backend /app/backend/dist/node_modules/ ./node_modules/
COPY --from=backend /app/backend/dist/hausmeister ./
COPY --from=migrations /drizzle/ ./drizzle/
COPY --from=frontend /app/frontend/dist/ ./public/
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 PUBLIC_DIR=/app/public PATH=/app:/usr/bin:/bin
# Same uid as the former bun user, so existing data volumes stay writable.
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["hausmeister", "healthcheck"]
CMD ["hausmeister"]
