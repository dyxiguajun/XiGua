<h1 align="center">XiGua</h1>

<p align="center">用一份 TOML 和几篇 Markdown，搭一个个人主页和博客。</p>

<p align="center">
  <a href="https://dyxiguajun.github.io/XiGua/">查看示例站</a> ·
  <a href="#在本机预览">本机预览</a> ·
  <a href="docs/README.md">使用手册</a>
</p>

<p align="center">
  <a href="https://dyxiguajun.github.io/XiGua/blog/"><img src="docs/images/blog.webp" alt="XiGua 生成的文章页，显示标签、站内搜索和文章摘要" width="720"></a>
</p>

把个人简介、链接和项目写在 `xigua.toml`，把文章放进 `posts/`。XiGua 用这些内容生成主页、博客、标签归档、RSS 和 sitemap。生成的文件可直接托管在 GitHub Pages 等静态站点服务上。

## 在本机预览

需要 Python 3.11 或更新版本。

```sh
git clone https://github.com/dyxiguajun/XiGua.git
cd XiGua
python -m venv .venv
source .venv/bin/activate
pip install -e .
xigua init my-site --title "我的站点"
cd my-site
xigua serve
```

Windows 上用 `.venv\Scripts\activate` 激活环境。打开 <http://localhost:8000/>。保存配置或文章后，会自动重建站点，刷新浏览器即可看到改动。想预览仓库自带的示例，直接在仓库根目录运行 `xigua serve`。

## 写文章和发布

```sh
xigua new "我的第一篇文章" --tags Python,笔记
xigua build
```

文章可以填写摘要、标签和自定义 URL，设为 `draft: true` 时会从默认构建中跳过。用 [使用手册](docs/README.md) 查配置字段、文章格式和命令参数。

`xigua build` 默认输出到 `dist/`。把 `site.url` 设成站点的公开地址，再发布这个目录。仓库自带的 [Pages 工作流](.github/workflows/pages.yml)会在推送 `main` 后构建示例站点。
