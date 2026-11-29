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

## 修改内容

| 内容 | 文件 |
| --- | --- |
| 首页简介和引文 | [profile.json](homepage/src/assets/profile.json) |
| 首页项目卡片和社交链接 | [siteLinks.json](homepage/src/assets/siteLinks.json) 和 [socialLinks.json](homepage/src/assets/socialLinks.json) |
| 博客配置、个人资料和项目列表 | [xigua.toml](xigua.toml) |
| 文章 | [posts/](posts/) |

运行 `xigua new "我的第一篇文章" --tags Python,笔记` 创建文章。可以在文章中填写摘要、标签和自定义 URL。`draft: true` 的文章会跳过默认构建。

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
