<h1 align="center">XiGua</h1>

<p align="center">用 Vue 搭一个个人主页，用 Markdown 写博客。整站可以部署到 NAS 或 GitHub Pages。</p>

<p align="center">
  <a href="https://home.dyxiguajun.dpdns.org/">在线主页</a> ·
  <a href="https://home.dyxiguajun.dpdns.org/blog/">博客示例</a> ·
  <a href="#在本机预览">快速上手</a> ·
  <a href="docs/README.md">使用手册</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a>
</p>

<p align="center">
  <a href="https://home.dyxiguajun.dpdns.org/blog/"><img src="docs/images/blog.webp" alt="XiGua 博客，显示文章摘要、标签与站内搜索" width="720"></a>
</p>

XiGua 把个人简介、项目入口和博客放进同一个静态站点。首页展示你的链接和项目，Python 生成器从 TOML 和 Markdown 生成文章、标签归档、RSS 与 sitemap。线上示例包含 [B 站字幕提取器](https://bili.dyxiguajun.dpdns.org/)、[进度 Progress](https://progress.dyxiguajun.dpdns.org/)和技术笔记。

## 在本机预览

安装了 Docker Compose 的话，可以直接启动与线上同样的站点。

```sh
git clone https://github.com/dyxiguajun/XiGua.git
cd XiGua
docker compose up -d --build --wait
```

浏览器打开 <http://127.0.0.1:18880/>。修改首页或文章后，再运行上一条 Compose 命令更新预览。

只修改博客或试用生成器时，用 Python 3.11+ 启动带自动重建的预览。

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -e .
xigua serve
```

Windows 上用 `.venv\Scripts\activate` 激活环境。打开 <http://127.0.0.1:8000/>。要创建独立站点，可以运行 `xigua init my-site --title "我的站点"`。

## 配置主页管理员

Docker 部署可以启用主页设置里的管理员登录。用 `python3 deploy/home_auth.py hash-password` 生成密码哈希，终端会隐藏输入。将下面三项写入 NAS 上权限为 `0600` 的私有环境文件。

```dotenv
XIGUA_HOME_ADMIN_USERNAME=<管理员用户名>
XIGUA_HOME_ADMIN_HASH=<生成的哈希>
XIGUA_HOME_AUTH_ORIGIN=https://home.example.com
```

`XIGUA_HOME_AUTH_ORIGIN` 填写站点的协议和主机，末尾无需斜杠。启动 Compose 时把 `XIGUA_HOME_AUTH_ENV_FILE` 指向该文件。默认未配置时，首页显示访客身份。GitHub Pages 同样支持访客浏览和主题切换。管理员会话最长持续八小时，认证服务重启后需要重新登录。

## 配置服务状态和设备活动

NAS 版使用 Gatus 定时探测公开服务，目标写在 [gatus.yaml](deploy/gatus.yaml)。公开首页从 `/api/status` 读取当前状态和每项服务最近最多 10 次探测，用 vue-charts 的 Tracker 显示状态历史。主页登录后可展开 `/api/status/admin` 的检查时间、响应耗时趋势和内网源站状态。Gatus 的原始接口只在 Compose 网络内可访问。 [Gatus 文档](https://github.com/TwiN/gatus#api) · [vue-charts](https://github.com/unovue/vue-charts) · [图表组件许可](homepage/public/licenses/vue-charts.txt)

「西瓜在干嘛」可接入自己部署的设备数据源。在管理员的私有环境文件中设置 `XIGUA_HOME_PRESENCE_API`。它读取与 Pimeng 看板兼容的 `success` 和 `data.pc`、`data.mobile` 字段，设备项需带 `access_time`。`XIGUA_HOME_PUBLIC_APPS` 接受应用名到公开文案的 JSON 映射。源为设备提供 `battery.level`、`battery.charging` 时，可以用 `XIGUA_HOME_SHARE_BATTERY=1` 公开电量和充电状态。设备名和窗口标题只有有效管理员会话能读取。 [Pimeng 看板接口字段](https://github.com/Pimeng/shijian-monitor/blob/8313da05387a26d82234394c5fa9ffaacab2f6ef/src/types/health.ts#L67-L84)

## NAS 控制台

管理员登录后，可在首页「西瓜在干嘛」卡片或「设置 → 账号」打开 [gethomepage](https://github.com/gethomepage/homepage) 控制台。控制台用 Custom API 小组件读取同一份 Gatus 摘要，并提供公开服务及私有 Progress 和任务预览的入口。使用 [compose.dashboard.yaml](compose.dashboard.yaml) 启用。在私有 Compose 环境文件里设置 `XIGUA_DASHBOARD_TAILNET_HOST` 为 NAS 的 MagicDNS 名称，`XIGUA_DASHBOARD_OWNER` 为允许访问的 Tailscale 登录名。再用 Tailscale Serve 将 HTTPS `9445` 代理到回环地址 `http://127.0.0.1:18881`。控制台校验 Serve 注入的拥有者身份，镜像使用上游发行版本，面板内容由 [deploy/dashboard/](deploy/dashboard/) 配置。 [Homepage Docker 安装](https://gethomepage.dev/installation/docker/) · [Tailscale Serve 身份验证](https://tailscale.com/docs/features/tailscale-serve#identity-headers)

## 修改内容

| 内容 | 文件 |
| --- | --- |
| 首页简介 | [profile.json](homepage/src/assets/profile.json) |
| 首页随机格言 | [maxims.json](homepage/src/assets/maxims.json) |
| 首页文章、搜索与天气模块 | [homeModules.json](homepage/src/assets/homeModules.json)。文章读取现成的搜索索引。搜索可设为 false，或在 search.searxng 指定自托管 HTTPS 搜索地址（例如 https://search.example.com/search）。天气可设为 false，或配置城市坐标 |
| 首页项目卡片和社交链接 | [siteLinks.json](homepage/src/assets/siteLinks.json) 和 [socialLinks.json](homepage/src/assets/socialLinks.json) |
| 首页随机背景 | [轮换逻辑](homepage/src/wallpapers.js) 在浏览器中实时请求 [LoliAPI](https://www.loliapi.com/docs/)、作者发布的鲸鱼娘「望海」日夜壁纸清单、[维基共享资源的俄勒冈海景](https://commons.wikimedia.org/wiki/Category:Seascapes_of_Oregon)。对随机动漫图筛选横竖屏、明度和大面积空白。首次全部失败时使用本地海岸图。访客可在设置中换图或查看[壁纸署名](homepage/public/licenses/wallpapers.txt) |
| 博客配置、个人资料和项目列表 | [xigua.toml](xigua.toml) |
| 文章 | [posts/](posts/) |

运行 `xigua new "我的第一篇文章" --tags Python,笔记` 创建文章。可以在文章中填写摘要、标签和自定义 URL。`draft: true` 的文章会跳过默认构建。

## 同步 B 站文章

可在 NAS 定时把公开专栏和明确标记的图文同步到博客。[配置与运行说明](docs/bilibili-sync.md)

## 构建与部署

Vue 首页需要 Node.js 24。合并后的 `dist/` 可直接用于静态托管。

```sh
xigua build
npm --prefix homepage ci --ignore-scripts
npm --prefix homepage run build
cp -R homepage/dist/. dist/
```

- GitHub Pages 通过仓库的 [Pages 工作流](.github/workflows/pages.yml)发布。使用自己的域名时，设置 `xigua.toml` 的 `site.url` 和首页构建时的 `VITE_SITE_URL`。
- NAS 通过 [Compose](compose.yaml)启动。部署自己的域名时，设置 Compose 的 `SITE_URL` 构建参数，并调整 [Nginx HTTPS 跳转目标](deploy/nginx.conf)。
- 更多配置和命令见[使用手册](docs/README.md)，也可阅读[完整搭建教程](https://home.dyxiguajun.dpdns.org/blog/%E7%94%A8-xigua-%E6%90%AD%E4%B8%80%E4%B8%AA%E8%87%AA%E5%B7%B1%E7%9A%84%E4%B8%BB%E9%A1%B5%E5%92%8C%E5%8D%9A%E5%AE%A2/)。

首页基于 [imsyy/home](https://github.com/imsyy/home)。[模板 MIT 许可](homepage/public/licenses/imsyy-home.txt) · [Pacifico 字体许可](homepage/public/licenses/pacifico.txt)

博客与首页复用基础图标和控件变量。首页使用流光配色，在原有壁纸上叠加低饱和渐变，浅色与深色各有独立的玻璃卡片配色。系统启用「减少动态效果」时保留静态渐变。[首页主题样式](homepage/src/style/style.scss)

博客的图标集和首页的 B 站图标使用 Font Awesome Free 6.7.2。[图标署名与许可](homepage/public/licenses/font-awesome-bilibili.txt)

首页已复用 imsyy/home 的 Vue 布局与格言结构。私有控制台继续运行上游 gethomepage 镜像，复用其书签、分组和 Custom API 小组件。天气小卡参考并适配 remio-home 的城市、状态和温度布局，数据来自固定城市的 Open-Meteo。 [gethomepage](https://github.com/gethomepage/homepage) · [remio-home 天气组件](https://github.com/kasuie/remio-home/blob/50efedacdbee510fbc1f7181debbc347d11fd8ec/src/components/weather/Weather.tsx) · [MIT 许可](homepage/public/licenses/remio-home.txt)

首页格言选自 Chinese-Poetry 收录的《论语》《增广贤文》《朱子家训》和《中庸》，语料转换为简体显示。[语料来源](https://github.com/chinese-poetry/chinese-poetry/tree/b8594f81a89752241442f2ce267d6f66f96704ee) · [MIT 许可](homepage/public/licenses/chinese-poetry.txt)


AI Farm 策划位于 `homepage/public/ai-farm/`，仅包含公开文案和独立模拟原型。更新时从 AI Farm 项目运行 `python3 publish/build.py <新目录>`，以完整的生成目录更新该静态副本。工作台入口为 `/ai-farm/`，策划正文位于 `/ai-farm/plan.html`。独立域名由既有 Cloudflare Tunnel 指向回环地址的专用静态端口，生产配置见 [Compose](compose.yaml) 和 [Nginx](deploy/nginx.conf)。

## 数字生活

查看 [数字生活状态与 NAS 监控手册](docs/digital-life.md)，了解 Mac 采集、历史、私有监控与部署。
