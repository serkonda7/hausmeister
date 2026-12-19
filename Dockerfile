# App image. Built and published by CI on tag push (.github/workflows/release-image.yml); the VPS only pulls it.
FROM oven/bun:1.5.0 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY packages/shared/package.json packages/shared/
RUN bun install --frozen-lockfile
COPY . .
# The SPA, and the backend compiled ahead of time to one executable (backend/scripts/build.ts).
RUN bun run build
# sharp loads native binaries at runtime, so it is installed as a real package
# (same pinned version as backend/package.json) instead of being compiled in. Copy the
# packages already resolved by the frozen lockfile: no registry lookup, no
# version drift, and no extra network call. The install is isolated, so sharp
# and its dependencies sit next to each other in its store entry (symlinks, hence -L).
RUN mkdir -p /out/node_modules \
 && cp -rL /app/node_modules/.bun/sharp@*/node_modules/. /out/node_modules/ \
 && rm -rf /out/node_modules/.bin /out/node_modules/@types \
 && cp backend/dist/hausmeister /out/ \
 && cp -r backend/drizzle /out/drizzle \
 && cp -r frontend/dist /out/public
# Smoke test: the executable loads sharp from node_modules beside it and encodes an image.
RUN cd /out && ./hausmeister selftest

# No bun and no shell: the executable carries the runtime. glibc and libstdc++ come
# from the base image (the executable and sharp's prebuilt libvips link against them).
FROM gcr.io/distroless/cc-debian13
WORKDIR /app
# The executable serves everything: the API, the migrations in ./drizzle (found from the working directory) and the built SPA in ./public.
COPY --from=build /out ./
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 PUBLIC_DIR=/app/public PATH=/app:/usr/bin:/bin
# Same uid as the former bun user, so existing data volumes stay writable.
USER 1000:1000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["hausmeister", "healthcheck"]
CMD ["hausmeister"]
