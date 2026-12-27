# Built from the repository root: the map is drawn from the mesh in api/data.
FROM node:24.18.0-alpine AS build
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY api/data /app/api/data
COPY web ./
# Addresses written into the pages. Empty: the address the page is opened from.
ARG VITE_PUBLIC_API_URL=""
ARG VITE_MCP_URL=""
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim
COPY web/nginx/nginx.conf /etc/nginx/nginx.conf
COPY web/nginx/static.conf web/nginx/proxy.conf /etc/nginx/
COPY --from=build /app/web/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/favicon.svg"]
