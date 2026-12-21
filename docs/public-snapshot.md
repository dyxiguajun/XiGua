# 公开文章快照与撤稿

把某个版本的站点源码、已验证的 B 站同步稿和**独立保存的最新撤稿单**合成一个新静态站。这个命令只读输入，不抓取网页、不启动同步器、不访问数据库、不部署。可在无 NAS、无 Git 命令的构建环境运行。

## 离线构建

用干净、已审核的 checkout 或源码包；不要把未标为草稿的本地笔记、私有图片或凭据放在公开输入目录中。按项目配置安装 Python 3.11+ 与现有依赖（Jinja2、Markdown、Pygments、PyYAML）。在源码根执行：

```sh
# 仅用仓库公开稿，不挂载同步状态；示例输出目录必须为空或不存在。
python -m xigua.public_snapshot --site . --output work/site-001 \
  --base-url https://example.org/blog-site/ --withdrawn /policy/withdrawn.json

# 叠加已有同步服务的只读状态，不要求升级或停止该服务。
python -m xigua.public_snapshot --site . --output work/site-002 \
  --base-url https://example.org/blog-site/ --withdrawn /policy/withdrawn.json \
  --state /inputs/article-sync --uid 12345
```

Python 等价入口：

```python
from pathlib import Path
from xigua.public_snapshot import render

result = render(root=Path("."), state=None, output=Path("work/site-003"),
                base_url="https://example.org/blog-site/",
                withdrawn=Path("/policy/withdrawn.json"), uid=None)
```

输出是完整 Python 生成器站点；文章、标签、RSS、站点地图、搜索索引和公开资源都在同一批次内。`render` 返回字典，CLI 成功时将其作为一行 JSON 输出。`slugs` 是可见文章，`withdrawn` 是禁用清单，均排序去重；这份控制数据不写入站点，避免将撤稿清单公开。`digest` 是包含全部成品相对路径、文件内容和规范撤稿单的 64 位十六进制摘要。移除了 RSS 运行时 `lastBuildDate` 与空站点的当日 `lastmod`，不使用文件时间戳做版本号。仅在摘要与**上次成功发布**的不同时推送，发布验证成功后再记账。用固定依赖、明确的文章日期和稳定 slug；普通生成器对缺日期的手稿会使用文件日期，页脚年份也随年份变化。

## 输入和边界

- 只信任已审查的仓库和受控同步器输出，Markdown 可以含原始 HTML。这里不是不可信投稿的清洗器。`posts/` 的 `.md`、`.markdown` 沿用原有标题与 slug 规则；隐藏稿、下划线开头的文件及 `draft: true` 不发布。歧义 slug、`community`、`archive` 等保留入口拒绝构建。不要给不同文章复用 slug。
- `--state` 指同步根而非网站目录。只读固定版本的 `current/imported/`，支持 `current -> releases/<版本>` 或独立导出的实目录。指定状态就必须给出 `--uid`。文件名、`bilibili_key`、`slug` 和 `bilibili_author` 必须一致。只有同源同步稿可以覆盖仓库中的同名初始稿；本地标为草稿时仍不可见。状态缺失、校验失败、版本指针变化时整批失败，**不要**自动改成无状态构建。
- 资源仅来自生成器和仓库的公开 `static/assets/`。`assets/bilibili/<编号>/` 仅打包同编号可见稿在正文图片或封面引用的本地图片，缺图报错。外部图片不下载。不会复制上一版 HTML、同步目录下的 `posts/`、数据库或社区内容。外部合并到前端包时要先移除旧 `blog/`、`tags/` 和 `assets/bilibili/`，不要只做增量覆盖。不得覆盖独立社区入口。

## 撤稿与回滚

1. 在代码和网站目录以外持久保存 UTF-8 JSON 数组，例如 `["manual-post", "bilibili-opus-1001", "中文短名"]`。使用最终规范 slug，不含 `blog/`、斜杠、扩展名或百分号编码。保留暂时不存在的历史条目。无撤稿也可用 `[]`；传入路径但文件缺失或错误会失败。省略参数或传 `None` 表示**没有策略**，只适用于不需要撤稿的独立示例。
2. 用同一把发布锁管理撤稿单的原子替换、构建、复查、切换和回滚。构建使用目标目录旁的临时目录，确认同步指针和策略未变后整体更名，不覆盖旧站。失败保留旧版本；紧急撤稿时先在入口阻断目标并清理缓存，不要因构建失败继续暴露旧副本。
3. 更换代码或回滚时仍从最新撤稿单重新生成，不得直接激活旧包或旧 `current`。确保源站、备用站、CDN、图片及旧镜像回退规则同步下架。撤稿不销毁原始历史、第三方缓存、订阅者副本或公开 Git 历史；也不会重写其他文章手工插入的链接或引用。
4. 可选：支持此参数的 `python -m xigua.bilibili_sync` 可在原参数外指定同一个 `--withdrawn`。每轮先应用策略变化，再访问上游；列表为空或请求失败不会删除历史，详情中途失败不会发布半轮更新。禁用稿保留在非公开 `imported/`，并跳过详情刷新。仅暴露 `current/site/`，绝不把同步根目录用作网站。新同步器在已经使用策略的状态上拒绝静默去掉参数；旧同步器不识别此保护。轮询存在延迟，不能替代主动重建和入口拦截。

独立测试：`python -B -m pytest -q tests/test_public_snapshot.py`。如包含可选的 POSIX 同步器，再运行 `tests/test_bilibili_sync.py`（需系统时区数据或 `tzdata`）。测试均使用本地合成稿件和临时状态。
