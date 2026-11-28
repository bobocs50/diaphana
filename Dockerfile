# Runs the demo server on the venue laptop or a teammate's machine without a local Node install.
#   docker build -t body-explained . && docker run --env-file .env -p 8787:8787 body-explained
# The app is built first; the image that runs carries only its files, not the tools that built it.
FROM node:24.22.3-alpine AS app
WORKDIR /app
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci --no-audit --no-fund
# The app reads the anatomy packs and the reference heart from outside web/ at build time.
COPY frontend/public/anatomy/ frontend/public/anatomy/
COPY prototype/ prototype/
COPY web/ web/
RUN cd web && npm run build

FROM node:24.22.3-alpine
WORKDIR /app
COPY server/ server/
COPY prototype/ prototype/
COPY web/ web/
COPY --from=app /app/web/dist/ web/dist/
COPY frontend/public/anatomy/ frontend/public/anatomy/
ENV HOST=0.0.0.0
EXPOSE 8787
# The official image ships an unprivileged "node" user; the server only reads its files
USER node
CMD ["node", "server/server.mjs"]
