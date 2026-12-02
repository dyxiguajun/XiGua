ARG SITE_URL=https://home.dyxiguajun.dpdns.org

FROM python:3.13-slim AS blog

WORKDIR /site
COPY pyproject.toml README.md ./
COPY xigua/ xigua/
RUN pip install --no-cache-dir .

COPY xigua.toml ./
COPY posts/ posts/
COPY static/ static/
ARG SITE_URL
RUN xigua build --base-url "$SITE_URL"

FROM blog AS bilibili-sync

RUN pip install --no-cache-dir tzdata
ENV PYTHONDONTWRITEBYTECODE=1
USER 65532:65532
ENTRYPOINT ["python", "-m", "xigua.bilibili_sync"]

FROM node:24-bookworm-slim AS homepage

WORKDIR /site/homepage
COPY homepage/package.json homepage/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY homepage/ ./
COPY xigua.toml /site/xigua.toml
COPY xigua/static/ui.css xigua/static/icons.svg /site/xigua/static/
COPY static/assets/ /site/static/assets/
ARG SITE_URL
RUN VITE_SITE_URL="$SITE_URL" VITE_HOME_AUTH=true VITE_HOME_STATUS=true npm run build

FROM python:3.13-slim AS auth

COPY deploy/home_auth.py deploy/home_status.py deploy/home_presence.py deploy/home_wallpapers.py deploy/home_network.py deploy/home_weather.py /app/
USER 65532:65532
ENTRYPOINT ["python", "/app/home_auth.py"]

FROM nginxinc/nginx-unprivileged:stable-alpine AS web

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=blog /site/dist/ /usr/share/nginx/html/
COPY --from=homepage /site/homepage/dist/ /usr/share/nginx/html/
