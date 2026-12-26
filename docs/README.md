# XiGua 使用手册

这份手册介绍 Python 静态站点生成器。`xigua init` 创建独立站点，不复制本仓库的 Vue 首页。要同时预览 Vue、About 和 AI Farm，见[完整站点预览](../README.md#在本机预览)。

## 安装

需要 Python 3.11 或更新版本。以下命令使用 Bash。

```bash
git clone https://github.com/dyxiguajun/XiGua.git
cd XiGua
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

只使用工具而不跑测试时，`pip install -e .` 就够了。

## 一次完整的初始化

```bash
xigua init blog --title "我的站点"
cd blog
xigua serve
```

`init` 会创建：

```text
blog/
├── xigua.toml
└── posts/
    └── welcome.md
```

想覆盖已有的同名文件：

```bash
xigua init blog --title "我的站点" --force
```

## `xigua.toml` 字段

### `[site]`

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `title` | 字符串 | 必填 | 站点标题，也用于页头、页脚和 RSS |
| `description` | 字符串 | `""` | 站点描述 |
| `url` | 字符串 | `""` | 完整站点地址，例如 `https://example.com`；为空时生成相对链接 |
| `lang` | 字符串 | `zh-CN` | `<html lang>` 和日期格式 |
| `author` | 字符串 | `""` | 作者名，用于版权和 JSON-LD |
| `accent` | 字符串 | `#ea580c` | 主题色，十六进制 |
| `favicon` | 字符串 | `""` | 标签页图标的站点相对路径。留空时使用生成的 SVG |
| `footer` | 字符串 | `""` | 页脚说明文字 |
| `cname` | 字符串 | `""` | 设置后会在输出目录生成 `CNAME` 文件 |

### `[profile]`

| 字段 | 说明 |
| --- | --- |
| `nameplate` | 可选的首页显示名，例如 `XiGua` |
| `status` | 名字下方的身份或近况 |
| `headline` | 简短的方向介绍，例如 `Python / Flutter / Arduino` |
| `bio` | 简介，支持换行 |
| `location` | 地点 |
| `avatar` | 头像 URL；头像和 `nameplate` 都留空时显示站点标题首字 |
| `backdrop` | 首页背景图的站点相对路径，例如 `assets/home-oregon-coast.webp` |

### `[[links]]`

```toml
[[links]]
label = "GitHub"
url = "https://github.com/your-name"
icon = "github"   # 可选，内置 github、video、subtitles
description = "开源项目与代码"
```

`url` 必须以 `http://`、`https://` 或 `mailto:` 开头。

### `[[projects]]`

```toml
[[projects]]
name = "项目名"
description = "一句话说明。"
url = "https://example.com"
tags = ["Python", "Flutter"]
year = "2026"
```

只有 `name` 是必填的。有 `url` 时项目名会变成链接。

### `[[nav]]`

不写时根据语言生成默认导航：

- 中文：首页 / 文章 / 标签
- 其他：Home / Writing / Tags

自定义示例：

```toml
[[nav]]
label = "首页"
href = ""

[[nav]]
label = "文章"
href = "blog/"

[[nav]]
label = "关于"
href = "about/"
```

`href` 相对于站点根目录。独立站点可以在 `static/about/index.html` 放入上例的页面。本仓库的[关于页](../homepage/public/About/)由 Vue 构建复制，完整站点请用 `href = "About/"`，注意大写 `A`。

### `[content]` 和 `[build]`

```toml
[content]
posts = "posts"   # 文章目录
static = "static" # 额外静态资源目录

[build]
out = "dist"      # 输出目录
```

路径相对于 `xigua.toml` 所在目录。生成器仅读取文章目录顶层的 `.md` 和 `.markdown` 文件，跳过以 `.` 或 `_` 开头的文件。

## 文章格式

```markdown
---
title: "标题"
date: 2026-02-14
tags:
  - Python
  - 笔记
description: "摘要"
draft: false
pinned: false
slug: "custom-slug"
cover: "https://example.com/cover.jpg"
---

正文。
```

### 标题推断顺序

1. front matter 的 `title`
2. 正文里的第一个 `# 标题`
3. 文件名去掉日期前缀后的部分

### 日期推断顺序

1. front matter 的 `date`
2. 文件名开头的 `YYYY-MM-DD`
3. 文件修改时间

### URL

默认由标题生成。中文会原样保留，空格和标点变成连字符：

```text
我的第一篇文章  ->  blog/我的第一篇文章/
Hello World     ->  blog/hello-world/
```

同一个 slug 出现多次时，后面的文章会变成 `slug-2`、`slug-3`，并在终端给出警告。

### 草稿与置顶

- `draft: true`：`xigua build` 默认跳过；`--drafts` 或 `xigua serve --drafts` 可以看到。
- `pinned: true`：在首页和文章列表中排在前面，置顶文章之间仍按日期排序。

## 输出内容

`xigua build` 默认清空输出目录。以下是生成器的主要产物，不含额外复制的 Vue 首页：

```text
dist/
├── index.html
├── 404.html
├── feed.xml
├── sitemap.xml
├── robots.txt
├── search-index.json
├── CNAME                # 仅配置了 site.cname 时
├── .nojekyll
├── assets/
│   ├── style.css
│   ├── ui.css
│   ├── app.js
│   ├── xigua-art/
│   ├── noto-sans-sc-v41/
│   ├── pygments.css
│   └── favicon.svg
├── blog/
│   ├── index.html
│   └── <slug>/index.html
└── tags/
    ├── index.html
    └── <tag>/index.html
```

`static/` 里的内容会复制到输出目录根部。例如 `static/images/a.png` 会变成 `dist/images/a.png`。

不想清空输出目录时：

```bash
xigua build --no-clean
```

## 本地预览

```bash
xigua serve
xigua serve --port 9000
xigua serve --drafts
xigua serve --no-watch
```

预览服务器会：

- 对 `/blog/` 这类路径返回对应的 `index.html`；
- 找不到页面时返回自定义 `404.html`；
- 监听配置、文章、`static/`、模板和内置静态文件，改动后自动重新构建；不监听 `homepage/`。

`serve` 用预览地址临时覆盖 `site.url`，默认是 `http://127.0.0.1:8000`。指定 `--host` 和 `--port` 后使用对应的地址和端口；监听 `0.0.0.0` 或 `::` 时，链接中的主机名改用 `localhost`。

## 构建时覆盖站点地址

```bash
xigua build --base-url https://preview.example.com
```

适合预览环境或临时部署到子路径。

## 壁纸 API 与图源校验

Vue 首页、博客和 AI Farm 都使用同源资源，不把访客请求直接发送到外部壁纸站。打开页面时，客户端从清单按明暗、构图和最近的选择抽图。首选图加载失败时尝试其他候选；无法读取清单时保留原有底图或渐变。

| 资源 | Compose | GitHub Pages / 静态托管 |
| --- | --- | --- |
| `assets/xigua-art/catalogue.json` | JSON 清单，带随机推荐头 `X-XiGua-Wallpaper` | 同一份清单，由客户端抽图 |
| `assets/xigua-art/credits.html` | 作品与字体署名 | 相同 |
| `GET /api/wallpaper` | `302` 到一张站内 WebP，`Link` 头指向作品署名 | 不提供服务器路由 |

下面的请求只用于本机 Compose，重定向本身不记录历史，两次直接请求可能抽中同一张图。

```sh
curl -sSI http://127.0.0.1:18880/api/wallpaper
curl -fsSL http://127.0.0.1:18880/api/wallpaper -o wallpaper.webp
```

### 添加或更换插画

1. 可通过 [Openverse](https://api.openverse.org/v1/images/) 查找作品，再到原作页核对作者、原始文件和再分发许可。当前[客户端校验](../xigua/static/xigua-art/api.js)只接受 `work` 指向 `https://commons.wikimedia.org` 或 `https://krita.org` 的作品，许可须为 CC BY 4.0 或 CC BY-SA 4.0。
2. 将图片转为 WebP。短边至少 1080 像素、长边至少 1920 像素。按照[清单](../xigua/static/xigua-art/catalogue.json)记录原作链接、来源 ID、原始与转码摘要、明暗、焦点、尺寸和署名。
3. 同步 [Nginx](../deploy/nginx.conf) 的 `split_clients` 图名与权重。若调整作者或许可，更新署名页和项目说明。运行下面的检查，提交时附上作者与许可链接。

```sh
python scripts/export_art.py --check
python scripts/export_art.py --check --verify-sources
python -m pytest
node --test homepage/tests/*.test.js
```

第一条在本地核对文件名、许可字段、WebP 摘要和抽样范围；第二条还会联网比对 Commons 文件指纹与 Openverse 授权记录，不会自动导入作品。[Krita 插画](https://krita.org/en/about/mascot/)的授权须人工复核。

## 自定义样式

优先使用 `static/` 覆盖，而不是改包内文件：

```text
static/
└── assets/
    └── style.css
```

构建时会先复制包内资源，再复制 `static/`，所以同名文件会被你的版本覆盖。升级 XiGua 时不会丢失。

主题色最简单的改法是 `xigua.toml` 里的 `site.accent`。它会被注入为 CSS 变量 `--accent`，影响链接、按钮、进度条和 favicon。

## 模板

模板在 `xigua/templates/`：

| 文件 | 页面 |
| --- | --- |
| `base.html` | 所有页面共享的 head、页头、页脚 |
| `index.html` | 首页 |
| `blog.html` | 文章列表 |
| `post.html` | 文章详情 |
| `tags.html` | 全部标签 |
| `tag.html` | 单个标签 |
| `404.html` | 404 页面 |

模板里可以使用：

- `site`：解析后的站点配置
- `url_for(path)`：根据当前页面深度生成相对链接
- `abs(path)`：生成绝对链接
- `datefmt` 过滤器：按 `site.lang` 格式化日期
- `tag_slug` 过滤器：把标签转成 URL 片段

## 常见问题

### 中文 URL 在 RSS 里变成了 `%E4%B8%AD...`

这是正常的 URL 编码，浏览器和阅读器会正确解码。

### 部署后样式或链接 404

检查 `site.url` 是否和实际部署地址一致。GitHub Pages 项目页应写成：

```toml
url = "https://<用户名>.github.io/<仓库名>"
```

### 修改文章后页面没变化

`xigua serve` 默认监听文件变化。如果用了 `--no-watch`，需要重新运行 `xigua build`，或刷新前手动构建。

### 构建提示 slug 重复

两篇文章标题相同。给其中一篇加 `slug`：

```yaml
slug: "another-post"
```

### 想删除示例文章

直接删除 `posts/welcome.md` 或 `posts/` 里不需要的 Markdown 文件，再构建。

## 开发与测试

```bash
pip install -e ".[dev]"
pytest
pytest --cov=xigua
```

测试使用临时目录，不会修改仓库里的 `dist/`。
