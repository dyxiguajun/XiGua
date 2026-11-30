# B 站文章同步

XiGua 可以把作者的公开专栏同步到博客。要把普通图文当作博客文章，在 B 站填写独立标题，并在标题开头加上 `【博客】` 或 `[博客]`。博客显示的标题会去掉该前缀。已有相同作者 ID 的同步稿也会继续检查。测试图文、普通动态、转载及需要权限的内容不会自动发布。

同步保留原稿链接、发布时间和稳定的投稿编号。博客日期按运行参数的时区显示，默认 `America/Los_Angeles`。原稿由对方站点生成的内容当作外部数据处理，只转换受支持的文章段落、代码、链接和 B 站 CDN 图片。互动卡片有可能只保留链接，评论和互动数据不进入博客。

## NAS 运行

先创建专用目录并将其所有者设为 UID/GID `65532:65532`，目录权限为 `0755`。在现有私有 Compose 环境文件设置以下值。

```dotenv
XIGUA_BILIBILI_UID=<自己的数字 UID>
XIGUA_BILIBILI_STATE=/path/to/bilibili-sync
XIGUA_BILIBILI_INTERVAL=21600
```

在现有 Compose 文件后增加 `-f compose.bilibili.yaml`，构建并启动 `web` 和 `bilibili-sync`。部署其他站点域名时修改 overlay 的 `--base-url`。容器启动便检查一次，之后默认每六小时检查。

同步服务只写这一个目录。它在新目录里生成文章、索引、标签、RSS 和 sitemap，成功后将 `current` 切到新版本。站点只读该目录。手写文章仍来自仓库 `posts/`。同步目录为空时 Web 回退到镜像内已构建的博客。更新博客源代码时同时更新 `web` 和 `bilibili-sync` 镜像，让两者使用同一份模板和手写文章。

查看最近一次执行情况。

```sh
docker logs --tail 30 xigua-home-bilibili-sync-1
```

B 站拒绝或限流时，该轮停止，仍可阅读上一次成功构建的文章。同步不会因为源列表暂时空白或稿件消失而从博客删除已收录内容。需要长期下架某一篇时，先停止同步服务，从其数据目录备份并移除相应的同步稿，同时移除仓库里的初始存档或源图文的博客标记。已显示的版本可通过切换到上一个 `current` 指向的版本回滚。

## 单次运行

```sh
python -m xigua.bilibili_sync \
  --uid 你的UID --state /path/to/preview-state \
  --base-url http://127.0.0.1:8000
```

用静态服务器预览该目录下的 `current/site`。所有请求均为匿名的公开 GET。当前运行不需要账号凭据，遇到验证页面或接口拒绝会保留上次发布。
