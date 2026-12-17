FROM denoland/deno:2.9.9 AS build
WORKDIR /app
COPY . .
RUN deno install --frozen && deno task build

# Fresh 빌드 산출물은 자체 완결형이라 node_modules 없이 실행된다.
FROM denoland/deno:2.9.9
WORKDIR /app
COPY --from=build /app/_fresh ./_fresh
COPY --from=build /app/posts ./posts
USER deno
EXPOSE 8000
CMD ["deno", "serve", "--cached-only", "--allow-read=/app", "--allow-env", "--host", "0.0.0.0", "--port", "8000", "_fresh/server.js"]
