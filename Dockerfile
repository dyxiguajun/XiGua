ARG SITE_URL=https://home.dyxiguajun.dpdns.org

FROM python:3.13-slim AS blog

WORKDIR /site
COPY pyproject.toml README.md LICENSE ./
COPY xigua/ xigua/
RUN pip install --no-cache-dir .

COPY xigua.toml ./
COPY posts/ posts/
COPY static/ static/
ARG SITE_URL
RUN xigua build --base-url "$SITE_URL"

FROM node:24-bookworm-slim AS homepage

WORKDIR /site/homepage
COPY homepage/package.json homepage/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY homepage/ ./
COPY static/assets/ /site/static/assets/
COPY xigua/static/ /site/xigua/static/
ARG SITE_URL
RUN VITE_SITE_URL="$SITE_URL" npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=blog /site/dist/ /usr/share/nginx/html/
COPY --from=homepage /site/homepage/dist/ /usr/share/nginx/html/
