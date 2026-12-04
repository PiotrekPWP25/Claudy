FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY public ./public
ENV PORT=8787 CLAUDY_DB=/data/claudy.db NODE_NO_WARNINGS=1
# The server runs as `node`, so the database folder must be its own: otherwise
# SQLite cannot create /data/claudy.db and the server exits at start.
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8787
USER node
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health || exit 1
CMD ["node", "server.mjs"]
