# Web client: a static Vite build served by nginx (architecture.md §9).
FROM node:24-bookworm-slim AS build

WORKDIR /app
ENV CI=true
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
COPY . .
RUN pnpm install --frozen-lockfile

# Baked in at build time. Empty: the page connects to ws(s)://<its own host>:8080.
ARG VITE_SERVER_URL=""
ARG VITE_STUDY=""
ENV VITE_SERVER_URL=$VITE_SERVER_URL VITE_STUDY=$VITE_STUDY
RUN pnpm --filter @qa/client build

FROM nginx:1.29-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/client/dist /usr/share/nginx/html
EXPOSE 80
