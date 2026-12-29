<p align="center">
  <img src="static/assets/xigua-favicon.png" width="72" alt="XiGua 站点图标">
</p>

<h1 align="center">XiGua</h1>

<p align="center">用 Vue 搭一个个人主页，用 Markdown 写博客。整站可以部署到 NAS 或 GitHub Pages。</p>

<p align="center">
  <a href="homepage/src/App.vue"><img src="https://img.shields.io/badge/Vue%203-287954?style=flat&amp;logo=vuedotjs&amp;logoColor=white" alt="Vue 3"></a>
  <a href="xigua/build.py"><img src="https://img.shields.io/badge/Python-306998?style=flat&amp;logo=python&amp;logoColor=white" alt="Python"></a>
  <a href="xigua/rendering.py"><img src="https://img.shields.io/badge/Jinja-8B3443?style=flat&amp;logo=jinja&amp;logoColor=white" alt="Jinja"></a>
  <a href="compose.yaml"><img src="https://img.shields.io/badge/Docker%20Compose-1269B2?style=flat&amp;logo=docker&amp;logoColor=white" alt="Docker Compose"></a>
</p>

<p align="center">
  <a href="https://home.dyxiguajun.dpdns.org/">在线主页</a> ·
  <a href="https://home.dyxiguajun.dpdns.org/blog/">博客示例</a> ·
  <a href="https://dyxiguajun.github.io/XiGua/ai-farm/">AI Farm 演示</a> ·
  <a href="#在本机预览">快速上手</a> ·
  <a href="docs/README.md">使用手册</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="#技术栈与源码">技术栈与源码</a>
</p>

<p align="center">
  <a href="https://dyxiguajun.github.io/XiGua/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/home-dark.webp">
      <img src="docs/images/home.webp" alt="XiGua 公开版首页：左侧是个人简介，右侧是本地时间、博客和项目入口" width="840">
    </picture>
  </a>
</p>

<p align="center"><sub>公开版 Vue 首页 · <a href="docs/images/home.webp">浅色</a> / <a href="docs/images/home-dark.webp">深色</a> · <a href="https://dyxiguajun.github.io/XiGua/">打开演示</a></sub></p>

<details>
<summary>查看博客：按标签浏览、搜索文章和调整阅读设置</summary>

<p align="center">
  <a href="https://dyxiguajun.github.io/XiGua/blog/"><img src="docs/images/blog.webp" alt="公开版博客的阅读设置、标签、站内搜索、紧凑模式开关和两篇示例文章" width="800"></a>
</p>

</details>

## 关于项目

XiGua 把个人简介、项目入口和博客放进同一个静态站点。首页展示你的链接和项目，Python 生成器从 TOML 和 Markdown 生成文章、标签归档、RSS 与 sitemap。线上示例包含 [B 站字幕提取器](https://bili.dyxiguajun.dpdns.org/)和技术笔记。

## 使用示例

- **读文章**：在[公开版博客](https://dyxiguajun.github.io/XiGua/blog/)按 `/` 搜索标题、摘要或标签。用 `Esc` 清空搜索，打开「阅读设置」调整字号和明暗，或启用紧凑模式快速浏览列表。
- **换壁纸**：打开或刷新 Vue 首页、博客和 AI Farm 时，从 16 幅插画中选一幅。浏览器允许本地存储时，下一次会避开上一幅；阅读、滚动、打开卡片时不换图。
- **试用 [AI Farm](https://dyxiguajun.github.io/XiGua/ai-farm/)**：网页演示任务状态和审批过程。数据是样例，不会连接真实设备或执行任务。About 保留独立的 3D 场景。

GitHub Pages 直接加载同源[作品清单](xigua/static/xigua-art/catalogue.json)，无需申请 API 密钥。通过下方 Compose 自托管时，还可请求 `GET /api/wallpaper`，得到跳向一张 WebP 的 `302`。详见[壁纸 API 与图源校验](docs/README.md#壁纸-api-与图源校验)。

## 在本机预览

要看完整公开版，用 Docker Compose 启动 Vue 首页、About、静态博客和 AI Farm 演示。在线主页的账号和投稿服务不属于这套静态站点。

```sh
git clone https://github.com/dyxiguajun/XiGua.git
cd XiGua
docker compose up -d --build --wait
```

浏览器打开 <http://127.0.0.1:18880/>。也可以直接访问 `/About/`、`/blog/` 或 `/ai-farm/`。修改首页或文章后，再运行上一条 Compose 命令更新预览。

只修改文章或试用生成器时，在仓库根目录用 Python 3.11+ 启动自动重建。这个预览使用 Python 模板首页，不构建 Vue、About 或 AI Farm。

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -e .
xigua serve
```

Windows PowerShell 上把激活命令换成 `.\.venv\Scripts\Activate.ps1`。打开 <http://127.0.0.1:8000/blog/> 预览文章。要创建独立站点，可以运行 `xigua init my-site --title "我的站点"`。

## 修改内容

| 内容 | 文件 |
| --- | --- |
| 首页简介和引文 | [profile.json](homepage/src/assets/profile.json) |
| 首页项目卡片和社交链接 | [siteLinks.json](homepage/src/assets/siteLinks.json) 和 [socialLinks.json](homepage/src/assets/socialLinks.json) |
| About 和 AI Farm 演示 | [About/](homepage/public/About/) 和 [ai-farm/](homepage/public/ai-farm/) |
| 博客配置、Python 模板首页的个人资料和项目列表 | [xigua.toml](xigua.toml) |
| 文章 | [posts/](posts/) |

运行 `xigua new "我的第一篇文章" --tags Python,笔记` 创建文章。可以在文章中填写摘要、标签和自定义 URL。`draft: true` 的文章会跳过默认构建。

## 技术栈与源码

| 功能 | 实现 |
| --- | --- |
| 主页 | [Vue 3](homepage/src/App.vue) 组织卡片和页面交互，[Vite](homepage/vite.config.js) 构建前端。 |
| 博客 | [Python 构建器](xigua/build.py) 从 Markdown 生成文章和索引，[Jinja 模板](xigua/templates/) 控制页面结构。 |
| 部署 | [Docker Compose](compose.yaml) 启动站点，[Nginx](deploy/nginx.conf) 负责静态文件与请求路由。 |

## 构建与部署

<p align="center">
  <a href="https://github.com/dyxiguajun/XiGua/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dyxiguajun/XiGua/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://dyxiguajun.github.io/XiGua/"><img alt="GitHub Pages" src="https://github.com/dyxiguajun/XiGua/actions/workflows/pages.yml/badge.svg"></a>
</p>

按上文安装 Python 包，准备 Node.js 24，然后在仓库根目录执行（以下使用 POSIX shell）。先生成博客，再把 Vue 产物合并进 `dist/`，用 Vue 首页替换模板首页。

```sh
xigua build
npm --prefix homepage ci --ignore-scripts
npm --prefix homepage run build
cp -R homepage/dist/. dist/
```

合并后的 `dist/` 可直接用于静态托管。再次运行 `xigua build` 或 `xigua serve` 默认会清空输出目录；要保留完整站点，请在重建博客后重新合并 Vue 产物。

- GitHub Pages：推送到 `main` 会触发 [Pages 工作流](.github/workflows/pages.yml)，只改文档也会触发。使用自己的域名时，设置 `xigua.toml` 的 `site.url` 和首页构建时的 `VITE_SITE_URL`。
- NAS 通过 [Compose](compose.yaml)启动。部署自己的域名时，设置 Compose 的 `SITE_URL` 构建参数，并调整 [Nginx HTTPS 跳转目标](deploy/nginx.conf)。
- 更多配置和命令见[使用手册](docs/README.md)，也可阅读[完整搭建教程](https://home.dyxiguajun.dpdns.org/blog/%E7%94%A8-xigua-%E6%90%AD%E4%B8%80%E4%B8%AA%E8%87%AA%E5%B7%B1%E7%9A%84%E4%B8%BB%E9%A1%B5%E5%92%8C%E5%8D%9A%E5%AE%A2/)。

## 许可、贡献与致谢

本项目自有代码和文档采用 [MIT + NO CLAUDE (MITNC-1.0)](LICENSE)。第三方模板、字体与插画保留各自的许可。

改动前请读[贡献指南](CONTRIBUTING.md)。可以通过 [Issues](https://github.com/dyxiguajun/XiGua/issues) 提交复现步骤和浏览器版本。

- 首页基于 [imsyy/home](https://github.com/imsyy/home)。[模板 MIT 许可](homepage/public/licenses/imsyy-home.txt) · [Pacifico 字体许可](homepage/public/licenses/pacifico.txt)
- 截图壁纸均为 David Revoy 的作品（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，经裁切和调色）：浅色首页 [Autumn Run](https://commons.wikimedia.org/wiki/File:2020-09-06_Autumn-Run_by-David-Revoy.jpg)、深色首页 [Rain City](https://commons.wikimedia.org/wiki/File:2022-12-06_Rain-City_by-David-Revoy.jpg)、博客 [Save Point](https://commons.wikimedia.org/wiki/File:2023-03-30_Concept-art-for-a-fictive-video-game-Save-Point_by-David-Revoy.jpg)。
- [Inter](xigua/static/xigua-art/Inter-OFL.txt) 用于拉丁字母和数字，[Noto Sans SC](xigua/static/noto-sans-sc-v41/OFL.txt) 按需载入中文分片。两者均按 SIL Open Font License 1.1 分发。
- David Revoy 的插画采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，Tyson Tan 的 [Kiki 插画](https://krita.org/en/about/mascot/)采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。作品经缩放、WebP 转码与屏幕裁切，各自沿用原许可。[查看逐幅作品与来源](https://dyxiguajun.github.io/XiGua/assets/xigua-art/credits.html)。
