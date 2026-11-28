# Runs the demo server on the venue laptop or a teammate's machine without a local Node install.
#   docker build -t body-explained . && docker run --env-file .env -p 8787:8787 body-explained
# Build the stage and atlas before copying their static files into the runtime image.
FROM node:24.22.3-alpine AS app
WORKDIR /app
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci --no-audit --no-fund
COPY atlas/package.json atlas/package-lock.json atlas/
RUN cd atlas && npm ci --no-audit --no-fund
# The app reads the anatomy packs and the reference heart from outside web/ at build time.
COPY frontend/public/anatomy/ frontend/public/anatomy/
COPY prototype/ prototype/
COPY samples/knee-labelled.svg samples/
COPY atlas/public/models/atlas.json atlas/public/models/
COPY web/ web/
RUN cd web && npm run build
COPY atlas/ atlas/
RUN cd atlas && npm run build

FROM node:24.22.3-alpine
WORKDIR /app
COPY server/ server/
COPY samples/knee-labelled.svg samples/
COPY prototype/ prototype/
COPY web/ web/
COPY --from=app /app/web/dist/ web/dist/
COPY --from=app /app/atlas/dist/ atlas/dist/
COPY frontend/public/anatomy/ frontend/public/anatomy/
ENV HOST=0.0.0.0
EXPOSE 8787
# The official image ships an unprivileged "node" user; the server only reads its files
USER node
CMD ["node", "server/server.mjs"]
