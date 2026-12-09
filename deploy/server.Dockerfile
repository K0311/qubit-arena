# Game server (architecture.md §9). Runs the TypeScript sources with tsx, like `pnpm start`,
# so the workspace packages need no separate build step.
FROM node:24-bookworm-slim

WORKDIR /app
ENV CI=true
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"

COPY . .
# Dev dependencies stay: tsx runs the server and the prisma CLI applies migrations at start.
# postinstall runs `prisma generate` (WebAssembly client, no engine download).
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER node
# Apply pending migrations, then start. Without DATABASE_URL the server keeps accounts in memory.
CMD ["sh", "-c", "if [ -n \"$DATABASE_URL\" ]; then pnpm --filter @qa/server db:migrate; fi && exec pnpm --filter @qa/server start"]
