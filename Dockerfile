# Targets: web (default, static site), chat, mock-model.

# Full dependencies; produces dist/ (public site) and dist-chat/ (chat index, never served by web).
FROM node:24-alpine AS build
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine AS chat-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:24-alpine AS chat
WORKDIR /app
ENV NODE_ENV=production CHAT_HOST=0.0.0.0 CHAT_PORT=8787
COPY --from=chat-deps /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY src/contracts ./src/contracts
COPY --from=build /app/dist-chat ./dist-chat
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:8787/api/chat/status',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "server/chat/index.ts"]

# No node_modules: the mock uses only Node built-ins and runs through type stripping.
FROM node:24-alpine AS mock-model
WORKDIR /app
ENV MOCK_HOST=0.0.0.0 MOCK_PORT=8788
COPY package.json ./
COPY server/mock-model ./server/mock-model
USER node
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:8788/__mock/stats',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/mock-model/index.ts"]

# Last stage, so a plain "docker build" yields the web image. The nginx master stays root to bind
# port 80; its workers, which handle requests, run as the unprivileged "nginx" user.
FROM nginx:stable-alpine AS web
ARG NGINX_CONF=nginx.conf
COPY ${NGINX_CONF} /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1/"]
