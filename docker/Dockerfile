# Build from the repository root: docker build -f docker/Dockerfile -t insight-gobyte .
FROM node:20-bookworm-slim AS build

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates

WORKDIR /insight

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx bower install --allow-root && npx grunt compile && rm -rf node_modules

# The versions are pinned in backend/package-lock.json: newer ones need Dash Core 18 or later
RUN cd backend && npm ci --omit=dev

FROM node:20-bookworm-slim

LABEL description="Insight explorer for GoByte Core 0.16.2.x and 0.17.x"

COPY --from=build --chown=node:node /insight /insight

USER node
WORKDIR /insight/backend

EXPOSE 3001

CMD ["node_modules/.bin/dashcore-node", "start"]
