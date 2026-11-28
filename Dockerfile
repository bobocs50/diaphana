# Runs the demo server on the venue laptop or a teammate's machine without a local Node install.
#   docker build -t body-explained . && docker run --env-file .env -p 8787:8787 body-explained
FROM node:24.22.3-alpine
WORKDIR /app
COPY server/ server/
COPY prototype/ prototype/
COPY web/ web/
COPY frontend/public/anatomy/ frontend/public/anatomy/
ENV HOST=0.0.0.0
EXPOSE 8787
# The official image ships an unprivileged "node" user; the server only reads its files
USER node
CMD ["node", "server/server.mjs"]
