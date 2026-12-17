FROM oven/bun:1.4.4 AS bun
FROM node:24.22.1-bookworm-slim AS build
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run lint && bun test && bun run build

FROM bun AS runtime
WORKDIR /app
LABEL org.opencontainers.image.source="https://github.com/MrWinRock/earthmc-web-data"
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/app.js /app/server/index.js /app/server/proxy.js ./server/
USER bun
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=10s --retries=3 CMD ["bun", "-e", "const r=await fetch('http://127.0.0.1:3000/health'); if(!r.ok || (await r.json()).status!=='ok') process.exit(1);"]
ENTRYPOINT ["bun", "server/index.js"]
