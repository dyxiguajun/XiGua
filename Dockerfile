FROM python:3.13-slim AS build

WORKDIR /site
COPY pyproject.toml README.md ./
COPY xigua/ xigua/
RUN pip install --no-cache-dir .

COPY xigua.toml ./
COPY posts/ posts/
COPY static/ static/
ARG SITE_URL=https://home.dyxiguajun.dpdns.org
RUN xigua build --base-url "$SITE_URL"

FROM nginxinc/nginx-unprivileged:stable-alpine

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /site/dist/ /usr/share/nginx/html/
