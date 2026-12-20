FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium-headless-shell fonts-liberation fonts-noto-core ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY src src
COPY fixtures/protocol fixtures/protocol
COPY scripts scripts
COPY web web
COPY deploy/harbor deploy/harbor
RUN chmod -R a+rX scripts web src fixtures deploy && chmod 755 deploy/harbor/print.sh && install -d -o node -g node /app/tmp
USER node
ENV CHROME_BINARY=/app/deploy/harbor/print.sh NODE_ENV=production
RUN node deploy/harbor/examples.mjs
ENV RP_HARBOR_PROFILE=me-testnet-v1
CMD ["node","deploy/harbor/serve.mjs"]
