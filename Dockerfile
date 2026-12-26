FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json schema.sql server.mjs sqlite.mjs ./
COPY --chown=node:node core ./core
COPY --chown=node:node public ./public
RUN mkdir -p runtime && chown node:node runtime
USER node
ENV HOST=0.0.0.0 PORT=3030
EXPOSE 3030
VOLUME ["/app/runtime"]
CMD ["node", "server.mjs"]
