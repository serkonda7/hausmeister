# OCR worker image (src/server.ts). Built from the repository root:
#   docker build -f ocr/Dockerfile .
# Published by CI with every release, as the tag <version>-ocr of the app's image.
FROM oven/bun:1.5.0 AS build
WORKDIR /app
COPY package.json bun.lock tsconfig.json ./
COPY frontend/package.json frontend/
COPY backend/package.json backend/
COPY packages/shared/package.json packages/shared/
COPY ocr/package.json ocr/
RUN bun install --frozen-lockfile --filter ocr
COPY packages/shared/src/bibliography/ packages/shared/src/bibliography/
COPY ocr/tsconfig.json ocr/
COPY ocr/src/ ocr/src/
RUN bun run --cwd ocr build

# Poppler draws the pages, tesseract recognizes German in roman type (deu) and Fraktur
# (frk). Only the programs, the libraries the final image lacks, and their data are taken along.
FROM debian:13-slim AS tools
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-deu tesseract-ocr-frk poppler-utils \
 && mkdir -p /out/usr/bin /out/usr/lib/x86_64-linux-gnu /out/usr/share/tesseract-ocr/5/tessdata \
 && cd /usr/bin && cp tesseract pdftoppm pdfinfo /out/usr/bin/ \
 && ldd tesseract pdftoppm pdfinfo | sed -n 's/.*=> \(\/[^ ]*\).*/\1/p' | sort -u \
  | grep -vE '/(libc|libm|libdl|librt|libpthread|libresolv|libgcc_s|libstdc\+\+|libgomp|libssl|libcrypto)\.so' \
  | xargs -I{} cp -L {} /out/usr/lib/x86_64-linux-gnu/ \
 && cd /usr/share/tesseract-ocr/5/tessdata && cp deu.traineddata frk.traineddata /out/usr/share/tesseract-ocr/5/tessdata/ \
 && cp -r --parents /etc/fonts /usr/share/fontconfig /usr/share/fonts/truetype/dejavu /out/

# No shell and no package manager, like the app image.
FROM gcr.io/distroless/cc-debian13
COPY --from=tools /out/ /
# Fail the build, not the first scan, when a library or a language is missing.
RUN ["/usr/bin/tesseract", "--list-langs"]
RUN ["/usr/bin/pdftoppm", "-v"]
RUN ["/usr/bin/pdfinfo", "-v"]
COPY --from=build /app/ocr/dist/ocr /app/ocr
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 PATH=/usr/bin:/bin
# The app's uid: it may read the uploads.
USER 1000:1000
EXPOSE 3000
CMD ["/app/ocr"]
