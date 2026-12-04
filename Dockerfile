FROM node:26.8.1-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm install --global corepack@0.36.0 && corepack enable
COPY package.json yarn.lock .yarnrc.yml ./
COPY apps/founder-review ./apps/founder-review
COPY packages ./packages
RUN yarn install --immutable && yarn workspace founder-review build && yarn cache clean --all

ENV NODE_ENV=production \
    FOUNDER_REVIEW_HOST=0.0.0.0 \
    RADAR_DB_PATH=/data/radar.sqlite
WORKDIR /app/apps/founder-review
CMD ["node", "scripts/local.mjs", "start"]
