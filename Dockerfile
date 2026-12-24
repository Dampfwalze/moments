FROM docker.io/oven/bun:1.3.3 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY index.html style.css tsconfig.json vite.config.ts ./
COPY src ./src
RUN bun run --bun build
COPY server.ts ./
RUN bun build server.ts --target=bun --outfile=server.js

FROM docker.io/oven/bun:1.3.3-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./
USER bun
EXPOSE 8080
CMD ["bun", "server.js"]
