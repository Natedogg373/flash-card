# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# Bake a placeholder base URL; the Node server rewrites it at runtime from BASE_PATH
# so one image works at `/` and at `/cards` without a rebuild.
ENV EXPO_BASE_URL=/__FLASH_BASE__
RUN npx expo export --platform web

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3004
ENV DATA_DIR=/data

COPY server ./server
COPY data ./data
COPY --from=web /app/dist ./dist

EXPOSE 3004
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3004) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
