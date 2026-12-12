FROM node:22-bookworm-slim

ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

COPY --chown=node:node . .
RUN mkdir -p /app/data/private \
    && chown -R node:node /app/data \
    && chmod 700 /app/data/private

USER node
EXPOSE 3000
CMD ["node", "server.js"]
