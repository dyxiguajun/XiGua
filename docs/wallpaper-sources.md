# XiGua 壁纸源 Reference

核验日期为 2026-12-01（America/Los_Angeles）。适用于首页横屏和竖屏背景。记录了本次可复现的请求与参考入口，新增来源前重新跑探测。以下维护日期来自源站更新日志、官方 API 发布日志或 GitHub 仓库的 `pushed_at`。仓库有活动只能证明项目仍在更新，服务稳定性和逐图许可需要另查。

## 按标签选源

| 标签 | 优先选择 | 可试的查询或参考入口 |
| --- | --- | --- |
| 二次元 | LoliAPI；Wallhaven 搜索 | `categories=010&purity=100`，横屏 `ratios=16x9`，竖屏 `ratios=9x16` |
| DeepSeek | stushansusu「望海」；鲸鱼娘社区资产库；Iphsiibl 画廊 | 海边、夜航、海底、书房等完整场景，核对投稿原文 |
| 风景 | Wikimedia Commons、Openverse | `Seascapes of Oregon`、`coastal sunset`、`mountain lake` |
| 氛围 | Openverse、Wikimedia Commons、NASA Image and Video Library | `foggy forest`、`blue hour city`、`nebula`；暗色背景先测文字对比度 |
| 角色 | Wallhaven、nekos.best、AI 萌化百科 | 用具体角色名和构图筛选，记录作者和原图页面 |
| 城市 | Openverse、Wikimedia Commons | `city skyline at dusk`、`night skyline`，优先完整城市景观 |
| 自然 | Wikimedia Commons、Openverse、NASA | `forest canopy`、`tide pools`、`Earth from space` |
| AI Agent 娘 | SelinLee AI 萌化百科、蓝色大肥鱼投稿档案、鲸鱼娘 Galgame 场景 | Claude、GPT、Gemini、Kimi、Grok；需要角色入镜时另外审核构图，模型主题房间可能没有角色 |
| 可爱 | nekos.best；Openverse 或 Wikimedia Commons 的动物照片 | `neko` 用于角色灵感，`red panda`、`sea otter` 用于照片；立绘、头像、表情包单独保留为参考 |

标签可叠加，例如「二次元 / DeepSeek / 氛围」。记录 `artwork_kind` 区分 `wallpaper`、`illustration`、`character-sheet`、`sticker`。先通过原图预览确认构图，再考虑加入背景轮换。

## 可调用的 API

| 来源 | 本次实际 GET | 维护与用途 | 接入要点 |
| --- | --- | --- | --- |
| [LoliAPI](https://www.loliapi.com/docs/) | `/acg/pc/`、`/acg/pe/` 最终均为 `200 image/webp`，CORS `*` | 个人项目自 2020 年运行，公开日志更新至 2025-11-12，本次仍可用。XiGua 已接入 | 匿名实时展示。服从源方条款，独立核对转载或存档所需的逐图权利。筛掉大面积白底并保留超时回退。[维护记录](https://www.loliapi.com/readme.html) |
| [Wikimedia Commons](https://www.mediawiki.org/wiki/API:Imageinfo) | 海景分类返回 5 个文件，JSON 和已抽查的缩略图支持 CORS | 长期运行的开放媒体库。XiGua 已接入俄勒冈海景 | `generator=categorymembers` 与 `prop=imageinfo` 合用。`origin=*` 允许跨域读取。同图可能存在多个许可，保留选中的许可、作者及文件页。浏览端可先试 1280px 缩略图。[分类接口](https://www.mediawiki.org/wiki/API:Categorymembers) · [署名字段](https://commons.wikimedia.org/wiki/Help:Machine-readable_data) |
| [Openverse](https://docs.openverse.org/api/) | `city skyline at dusk` 返回 3 条 Flickr 结果，许可字段为 `by`，API CORS `*` | WordPress 开源项目。官方 API 更新日志有 2026-11-29 的发布记录 | 适合城市、风景、自然、氛围关键词。逐图检查原站许可和 `foreign_landing_url`。图像源的 CORS、尺寸与可达性独立复测；同一图片可能也被 Commons 收录。[发布记录](https://github.com/WordPress/openverse/releases) |
| [Wallhaven](https://wallhaven.cc/help/api) | 二次元 SFW 横屏查询返回 200，`meta.total=48823`；`q=deepseek&purity=100` 本次为 0；API 未返回 CORS 头 | 社区壁纸检索，正文档提供分辨率、宽高比和安全等级 | Agent 或服务端检索；首页浏览器不可依赖跨域直接读取搜索接口。用 `purity=100`，记录 `id/path/source/url`，抽查原作者与展出许可后再加入候选；不公开镜像未授权批次。 |
| [nekos.best](https://docs.nekos.best/getting-started/api-endpoints.html) | `neko?amount=4` 返回 200、CORS `*`，有作者、源页、尺寸，4 张样本均为竖图 | 社区自述自 2021-02 运行，文档仓库 2026-11-22 有推送 | SFW 的角色/可爱参考。先预览构图，图库并非专门的壁纸库。按服务条款使用，禁止批量提取、缓存及重新托管素材。[维护说明](https://docs.nekos.best/getting-started/introduction.html) · [条款](https://docs.nekos.best/legal/tos.html) |
| [NASA Image and Video Library](https://api.nasa.gov/) | `q=nebula&media_type=image&page_size=3` 返回 3 条，API CORS `*` | NASA 官方长期公开媒体库，可补充太空和地球氛围照片 | 读取 `collection.items`、`data[0].nasa_id` 和素材链接。检查单项版权和摄影署名，第三方内容与 NASA 标识按媒体指引处理。[接口文档](https://images.nasa.gov/docs/images.nasa.gov_api_docs.pdf) · [媒体使用指引](https://www.nasa.gov/nasa-brand-center/images-and-media/) |

Unsplash 和 Pexels 有长期维护的官方接口，均需完成各自授权和展示规则。本轮没有使用密钥探测。Pexels 明确限制将其内容做成壁纸应用，作为摄影参考保留。保罗 API 的 GitHub 源可连通，上次连续抽查 5 张均是 1920×1080 白底角色图，首页轮换性价比低。[Unsplash 接口](https://unsplash.com/documentation) · [Pexels 指引](https://www.pexels.com/api/documentation/#guidelines) · [保罗接口](https://api.paugram.com/help/wallpaper)

## DeepSeek 与 AI Agent 娘作者参考

| 来源 | 实际可读入口 | 维护证据与边界 |
| --- | --- | --- |
| stushansusu 的「鲸鱼娘·望海」 | [作者清单 skin.json](https://raw.githubusercontent.com/ShiroEirin/dsh-web-ui/f8d8a6040435ece4be5ff103ea6c18e4467065c1/market/dist/assets/skins/whale-maid/skin.json) | XiGua 已接入，锁定发布版本。通过 `contributes.backgroundMedia.light/dark.src` 读取两张同构图日夜版，CC BY-NC-SA 4.0；仓库 2026-11-29 有推送。 |
| TreapGoGo 鲸鱼娘资产库 | [上游投稿清单](https://raw.githubusercontent.com/TreapGoGo/deepseek-whale-girl/main/site/assets/gallery/manifest.json) · [项目说明](https://github.com/TreapGoGo/deepseek-whale-girl) | 社区仓库 2026-10-24 有推送。通过 `issueUrl` 追原作者；代码 MIT 不覆盖素材。标注「高清壁纸」的 [投稿 #82](https://github.com/TreapGoGo/deepseek-whale-girl/issues/82) 本身写明作者未知，暂作构图参考。 |
| Iphsiibl 鲸鱼娘图集 | [社区 JSON](https://iphsiibl.github.io/deepseek-whale-girl-gallery/community/_meta.json) · [分类 JSON](https://iphsiibl.github.io/deepseek-whale-girl-gallery/_gallery.json) · [逐图署名](https://github.com/Iphsiibl/deepseek-whale-girl-gallery/blob/main/ATTRIBUTION.md) | 社区 JSON 实测 200/CORS `*`，含 206 件，清单日期 2026-11-16，仓库 11 月底有推送。分类里有三视图和立绘，图库标注要回到原投稿或作者声明复核。 |
| SelinLee AI 萌化百科、lmy414 蓝色大肥鱼 | [AI 萌化百科许可](https://github.com/SelinLee/ai-moe-atlas/blob/main/RIGHTS.md) · [投稿档案](https://github.com/lmy414/ai-girl-stickers) · [CC0 千问投稿](https://github.com/lmy414/ai-girl-stickers/issues/16) | 两仓库本次均在近一周内有推送。适合角色设计、署名链和授权参考。即使有 CC0，千问这张依旧是立绘，场景完整度独立审核。 |
| JAdpp 鲸鱼娘 Galgame | [逐图声明与场景列表](https://github.com/JAdpp/dsh-whale-galgame/blob/main/NOTICE.md) · [Claude 书房 WebP](https://raw.githubusercontent.com/JAdpp/dsh-whale-galgame/main/assets/default/bg-claude-writing-study.webp) | 仓库 2026-11-21 有推送，Claude 书房实测 200 WebP。另有 DeepSeek 海边书房、GPT 工作室、Gemini 创意工作室、Kimi 月下书房及 Grok 电子工作室，都是环境构图参考。按 NOTICE 对目标文件逐项核对原图和许可，再决定是否展示。 |

截至本次核验，未找到同时支持 DeepSeek 或多模型 AI Agent 娘、可长期追踪维护、能检索专用壁纸且有逐图授权的独立随机 API。已验证的方案是以作者发布的 JSON 或社区目录做发现，再按构图与许可建立少量可展示的候选。

## NAS 壁纸审核

公开主页优先轮换已审核的图片。2026-12-02 新增两个公开备用来源，Wikimedia Commons 的海景、山湖和瀑布分类，以及 Openverse 索引的 Flickr 风景照片。页面选中 Commons 后，下次优先尝试 Openverse。响应失败、超时或找不到合适图片时，继续尝试其他来源，包括固定版本的「望海」和两张本地海岸照片。

两个备用来源保留作者、原图页和许可。Openverse 仅查询预设风景主题，过滤敏感结果，并接受带署名和许可链接的 CC BY、CC BY-SA 或 CC0 图片。管理员仍可在「设置 → 壁纸审核」预览候选，确认内容、构图和逐图展出许可后加入审核库。

- 刷新会记住本标签页上一张公开壁纸，手动「换一张」也会排除当前图。远端不可用时，俄勒冈海岸和坎农海滩日落可离线轮换，设置会显示来源。[坎农海滩日落原图](https://commons.wikimedia.org/wiki/File:Oregon_coast_sunset_(54085851406).jpg)
- Wikimedia Commons 的候选保留作者、原图页和许可，审核记录保存当时预览内容的 SHA-256。首页加载候选后比对摘要，原图或缩略图改动时回退到其他壁纸。
- LoliAPI 暂作预览来源，因为响应不能稳定关联到逐图授权。新来源先按上方的复测清单验证，审核库不保存或重新托管图片文件。
- 敏感壁纸开关由管理员在当前页面主动开启，默认关闭。访客接口只返回公开记录。管理员退出后，页面会清除敏感背景。
- NAS 的 Compose presence 配置将 SQLite 审核库写入已有的私有数据目录。静态 GitHub Pages 使用固定素材。

## Agent 复测命令

```bash
origin='https://home.dyxiguajun.dpdns.org'
# 用 GET 和 -L 检查跳转后的图片响应，勿以 HEAD 代替
curl -fsSL -D - -o /dev/null -H "Origin: $origin" 'https://www.loliapi.com/acg/pc/'
curl -fsSL -D /dev/stderr -H "Origin: $origin" 'https://wallhaven.cc/api/v1/search?categories=010&purity=100&sorting=random&atleast=1920x1080&ratios=16x9' | jq '.meta.total'
curl -fsSL -G 'https://api.openverse.org/v1/images/' --data-urlencode 'q=city skyline at dusk' --data-urlencode 'license_type=commercial,modification' --data-urlencode 'page_size=3' | jq '.results[] | {title,creator,license,license_url,foreign_landing_url}'
curl -fsSL -G 'https://commons.wikimedia.org/w/api.php' --data-urlencode 'action=query' --data-urlencode 'generator=categorymembers' --data-urlencode 'gcmtitle=Category:Seascapes of Oregon' --data-urlencode 'gcmtype=file' --data-urlencode 'gcmlimit=5' --data-urlencode 'prop=imageinfo' --data-urlencode 'iiprop=url|size|extmetadata' --data-urlencode 'iiextmetadatafilter=Artist|LicenseShortName|LicenseUrl' --data-urlencode 'iiurlwidth=1280' --data-urlencode 'origin=*' --data-urlencode 'format=json' --data-urlencode 'formatversion=2' | jq '.query.pages | length'
```

记录每张候选图的 `source_page`、`image_url`、`author`、`license_url`、`width`、`height`、`tags`、`artwork_kind`、`checked_at`。至少检查最终 GET 状态、类型、图片域名 CORS、浏览器加载、横竖屏裁切和失败回退。静态作者清单使用固定提交并记录核验日期。手动入库使用 [首页壁纸审核](#nas-壁纸审核)。
