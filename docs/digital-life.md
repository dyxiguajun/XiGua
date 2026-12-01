# 数字生活状态与 NAS 监控

管理员登录后，首页「西瓜在干嘛」卡片和「设置 → 账号」都提供「活动历史」「NAS 资源监控」及「NAS 控制台」。这些入口经 Tailscale Serve 验证拥有者身份。Beszel 使用自己的登录。凭据保存在授权设备的私有配置中。公开主页显示设备实时摘要和 Gatus 服务状态。

## 组件与数据流

| 组件 | 用途 | 上游 |
| --- | --- | --- |
| ActivityWatch 0.14.3 | Mac 前台应用、空闲、时间线、分类、统计、持久化与导出 | [桌面发行包与许可](https://github.com/ActivityWatch/activitywatch/tree/v0.14.3) · [Rust 服务及 aw-sync，MPL-2.0](https://github.com/ActivityWatch/aw-server-rust) · [窗口采集器，MPL-2.0](https://github.com/ActivityWatch/aw-watcher-window) |
| Syncthing 2.1.7 | 通过设备证书配对，在 Tailnet 传输 ActivityWatch 同步文件 | [Syncthing，MPL-2.0](https://github.com/syncthing/syncthing/tree/v2.1.7) |
| media-control 0.9.1 | 经 Homebrew 单独安装，读取 Mac 系统播放状态 | [media-control](https://github.com/ungive/media-control) · [Homebrew 配方](https://formulae.brew.sh/formula/media-control) |
| Beszel 0.21.2 | NAS 资源、容器指标与告警界面，使用 PocketBase 持久化 | [Beszel，MIT](https://github.com/henrygd/beszel/tree/v0.21.2) |
| HAProxy | 放行 Beszel 所需的 Docker 版本、容器列表和资源统计接口 | [HAProxy 官方镜像](https://hub.docker.com/_/haproxy) |
| Gatus、Homepage | 服务可用性探测和私有工具入口 | [Gatus](https://github.com/TwiN/gatus) · [Homepage](https://github.com/gethomepage/homepage) |
| ActivityWatch Android 0.14.3 | Android 历史采集候选，支持应用用量和经授权的媒体会话 | [aw-android，MPL-2.0](https://github.com/ActivityWatch/aw-android/tree/v0.14.3) |

XiGua 的 Python 桥接负责转换当前应用、空闲、电量和媒体，发布到独立设备密钥保护的 v2 入口。服务端每台设备保留一份快照，并向现有公开和管理员接口投影不同字段。ActivityWatch 保存长期历史。Mac 断线期间可继续写入本地数据库，恢复连接后通过 aw-sync 和 Syncthing 补传。NAS 导入服务每分钟检查已接收的同步文件。

## 权限和隐私

- Tailscale 端口 9445 为 Homepage，9446 为实时上报，9447 为 ActivityWatch，9448 为 Beszel，22000/TCP 为 Syncthing。使用 Serve，关闭 Funnel。ActivityWatch 数据接口、Syncthing 管理接口和 Docker 指标套接字均没有公网入口。
- 给每台设备分配随机上传密钥。注册表使用 SHA-256 摘要，移除设备或替换摘要可即时撤销旧密钥。网页认证与设备密钥独立。
- 注册表控制是否公开应用名、音乐和电池。Mac 默认仅记录应用名和空闲状态，窗口标题和 URL 脱敏，并排除常见密码管理器。音乐仅从允许的播放器读取和上报。
- 暂停 Mac 会停掉窗口与空闲采集器，并跳过读取系统媒体和电池。服务器收到暂停后清空当前快照。之前已经保存的历史可继续传输。离线时，旧快照最多显示 90 秒。
- Android 停止同步后仍可能本地采集。正式接入前须验证撤销「使用情况访问」后，重新授权是否会回填暂停区间。验证前保持自动上传关闭。

## Mac 安装

先安装官方依赖。

    brew install --cask activitywatch
    brew install media-control syncthing

在当前用户的 ~/Library/Application Support/XiGua Presence 下建立 0700 目录，准备 0600 的 upload.key，并按以下格式填写同权限的 client.json。

    {
      "deviceId": "mac",
      "endpoint": "https://<nas>.ts.net:9446/api/v2/ingest",
      "musicPlayers": ["com.apple.Music", "com.netease.163music", "com.spotify.client"],
      "excludeApps": ["(?i)1password", "(?i)bitwarden", "(?i)keychain", "(?i)^passwords$"],
      "syncDirectory": "/Users/<user>/Library/Application Support/XiGua Presence/sync",
      "syncthingHome": "/Users/<user>/Library/Application Support/XiGua Presence/syncthing"
    }

确实需要保存窗口标题时，设置 windowTitles 为 true，并在 macOS 提示后手动授权辅助功能。桥接读取 macOS 系统证书包执行 HTTPS 校验。专用的 ActivityWatch 在回环端口 5658 运行。应只开启一组窗口和空闲采集器。

    ROOT="$HOME/Library/Application Support/XiGua Presence"
    python3 clients/mac_presence.py --config "$ROOT" run
    python3 clients/mac_presence.py --config "$ROOT" pause
    python3 clients/mac_presence.py --config "$ROOT" resume

用 launchd 配置登入后自动运行。

    mkdir -p "$HOME/Library/LaunchAgents"
    PLIST="$HOME/Library/LaunchAgents/org.xigua.home-presence.plist"
    python3 clients/mac_presence.py launch-agent > "$PLIST"
    launchctl bootstrap "gui/$(id -u)" "$PLIST"

在 Mac 和 NAS 的 Syncthing 中通过 Device ID 配对。Mac 文件夹 ID 可用 xigua-activity-mac，设为仅发送。NAS 地址为 tcp://<nas>.ts.net:22000，文件夹设为仅接收，容器目录为 /var/syncthing/folders/mac。关闭全局发现、中继、NAT 穿透和局域网发现。为每台设备使用单独的目录与配对授权。

## NAS 部署和恢复

- 叠加 compose.dashboard.yaml、compose.presence.yaml、compose.activity.yaml、compose.monitoring.yaml。用 docker compose config --quiet 验证，再用独立项目名和不同回环端口测试。
- XIGUA_PRESENCE_CONFIG 指向注册表所在目录，XIGUA_PRESENCE_DATA、XIGUA_ACTIVITY_DATA、XIGUA_BESZEL_DATA 指向持久化目录。容器使用 UID/GID 65532。XIGUA_DOCKER_GID 使用 NAS 上 /var/run/docker.sock 的实际组 ID。Beszel Agent 的 TOKEN 和 KEY 写入独立的 0600 文件。
- 备份私有配置、ActivityWatch 数据目录、同步文件及 Beszel 数据目录。Syncthing 的配置目录包括设备证书和私钥，恢复配对时一并使用。备份应仅拥有者可读，保存在与生产数据隔离的存储上。数据库运行期间可用 SQLite 在线备份接口或一致性快照。
- ActivityWatch 原生设置提供导出。恢复时把 activity.sqlite 的一致性副本复制到隔离目录，用 SQLite quick_check 验证，再启动隔离服务核对桶和记录。切换生产数据库前，停掉导入和写入服务，保留原库副本。
- 要删除活动历史，先暂停同步，在源设备及副本删除记录或桶。aw-sync 不会传播删除。重新同步前应确认历史同步文件已处理，否则可能重新导入。
- Beszel 通过原生界面配置历史趋势、阈值和通知渠道。SMART 默认关闭。启用前核对物理盘设备映射及权限范围。

## 统计口径

ActivityWatch 原生界面可按设备查看应用、时间线和自定义分类。学习、开发、创作和游戏分类可以在「设置 → 分类」配置。设备时长按各设备的有效活动计算，Mac 依据空闲桶过滤，Android 依据有效前台会话。跨设备个人总活跃时长取有效区间并集。ActivityWatch 查询语言提供 period_union。用两台模拟设备各 60 秒、重叠 30 秒验证过并集查询得到 90 秒。现有多设备图表的统计口径需按视图检查。 [ActivityWatch 查询 API](https://docs.activitywatch.net/en/latest/api.html) · [period_union 源码](https://github.com/ActivityWatch/aw-server-rust/blob/master/aw-transform/src/period_union.rs)

## Android 与 Windows

- 核对了皮梦的公开仓库、提交和许可。shijian-monitor 使用 Axios 读取 /api/window。SpyYourDesktop 用 WinUI/.NET 8 和 SMTC，采用 GPL-3.0。Steam 插件查询 Steam 在线和游戏状态。公开仓库中未找到对应的 Android 客户端或 v2 接收端。XiGua 复用了公开协议。 [shijian-monitor](https://github.com/Pimeng/shijian-monitor) · [SpyYourDesktop 协议](https://github.com/Pimeng/SpyYourDesktop/blob/master/PROTOCOL.md) · [Steam 插件](https://github.com/Pimeng/steam-status-push-plugin)
- Android 安装官方 APK 后，手动授予「使用情况访问」。读取媒体另需「通知使用权」。用应用的目录选择器选择专用目录，再与 Syncthing-Fork 配对。OPPO 上须验证锁屏、后台、断网和拔线。官方客户端约每 15 分钟同步，适合历史。实时应用、媒体进度和电池仍需采集适配。 [Android 同步调度](https://github.com/ActivityWatch/aw-android/blob/v0.14.3/mobile/src/main/java/net/activitywatch/android/SyncScheduler.kt) · [Syncthing-Fork](https://github.com/researchxxl/syncthing-android)
- 官方标准版 Android 0.14.3 的同步设置位于原生左侧抽屉「Misc → Sync Settings」。OPPO 手势导航会抢占从左边缘向右滑。暂时改用系统的三键导航即可打开抽屉。进入后按「Choose Directory」，选择并授权专用文件夹，再开启「Enable Sync」，首次自动同步约一分钟。若页面文字与背景同色，可先切换到系统浅色。ADB 可以操作界面，Manifest 将 SyncSettingsActivity 标为 android:exported=false，直接通过 am start 调用会被系统拒绝。上游已将同步入口加入新版 Web 面板菜单，0.14.3 及 0.14.4b1 发行在该入口交付之前。 [v0.14.3 Manifest](https://github.com/ActivityWatch/aw-android/blob/v0.14.3/mobile/src/main/AndroidManifest.xml#L61-L66) · [同步菜单与上游修复](https://github.com/ActivityWatch/aw-android/issues/378) · [原生设置页主题问题](https://github.com/ActivityWatch/aw-android/issues/384)
- 已在隔离环境验证官方 Android 0.14.3 导出的应用、媒体、解锁和网页记录。专用目录可能使用三级布局的 test.db 名称，NAS 导入入口也支持 sync.db。Android 当前版本缺少可靠的暂停采集入口，启用生产自动上传前须确认隐私处理。 [上游暂停采集议题](https://github.com/ActivityWatch/aw-android/issues/385)
- Windows 使用 [本机采集器](../clients/windows_presence.cs)向同一个 Tailnet v2 接收端报告电池、充电、空闲和游戏。它从 Steam 读取运行中的游戏。其他启动器或独立游戏可在应用目录的 games.json 中添加进程名到显示名称的映射，进程名省略 .exe。客户端另向管理员报告前台程序的进程名和 CPU、内存使用率。它不读取窗口标题、浏览器标签页、URL 或文件内容。公开卡片继续只使用已允许公开的游戏和设备状态。
- 手机接入前，需要真机授予「使用情况访问」并验证前台、锁屏和暂停。每台手机使用自己的设备 ID 和上传密钥，NAS 接收并按注册表决定公开哪些字段。

### Windows 安装与内存限制

在 PowerShell 中运行，使用自己的 Tailnet 域名和设备 ID。

    $endpoint = 'https://<nas>.ts.net:9446/api/v2/ingest'
    .\clients\install_windows_presence.ps1 -Endpoint $endpoint -DeviceId windows -Prepare

在 NAS 的 presence-config/devices.json 注册该设备，填写通过 Get-FileHash 计算的 upload.key 的 SHA-256 小写摘要。按需要设置 shareApp、shareBattery。upload.key 位于 %LOCALAPPDATA%\XiGuaPresence，始终保存在本机。再次执行安装命令并省略 -Prepare，即可启动并设为当前 Windows 用户登录后运行。

客户端每 20 秒尝试上报。Windows 发出低内存通知，或可用物理内存低于 1.5 GiB 时，守护进程结束采集进程并释放其内存。可用内存升至 2.5 GiB 且低内存通知解除时，守护进程自动恢复采集。守护进程和采集进程均使用 Windows 后台优先级。低内存期间，主页上的设备状态会在最后一次上报过期后变为离线。

在应用目录创建 pause.flag 可手动暂停采集，移除该文件后恢复。runtime-state.json 记录运行或暂停状态，report.json 记录最近一次服务器回执。

## 首页管理员监控

管理员可在「实时监控」中分别显示或隐藏电脑占用、服务器网络和服务器延迟三张卡片。卡片选择保存在本机浏览器，退出管理员会话会隐藏所有监控数据。

- 电脑占用显示 Windows 设备的 CPU 和物理内存用量。设备约每 20 秒上报一次，NAS 保留最近 30 分钟、最多 90 个采样。前台程序名仅出现在管理员详情。
- 服务器网络显示 NAS 默认 IPv4 路由所在网卡的收发速率。监控 Compose 以只读方式提供主机网络计数器。多网卡可在私有部署环境的 XIGUA_HOME_NET_INTERFACE 指定网卡。网卡切换和计数器复位时重新采样。
- 服务器延迟使用 Gatus 的公网主页和内网源站 HTTP 响应时间，失败探测不填入虚构延迟。图表沿用 [vue-charts LineChart](https://vue-charts.com/charts/line-chart)，卡片上方读数和下方趋势的组合参考 [Motrix 活动面板](https://github.com/agalwood/Motrix/blob/5a07c6c592bb1e287bd0158fd7160bdeee0d3af7/src/renderer/routes/downloads/inspector/activity-chart-model.ts)。

## 故障排查

- 设备显示离线时，展开「西瓜在干嘛 → 管理员详情」查看最后收到上报的时间、已多久未上报和判为离线的时间。v2 设备 90 秒没有上报就会显示离线。只有设备通过设备密钥认证的 v2 请求明确上报暂停原因时，详情才会显示该原因。
- Windows 的 Yoga 客户端触发低内存保护时会停止采集，NAS 只能看到心跳超时。在 Yoga 本机检查 %LOCALAPPDATA%\XiGuaPresence\runtime-state.json 和 report.json。paused-memory 表示该客户端停止采集以释放内存。默认低于 1.5 GiB 或收到 Windows 低内存通知时暂停，回到 2.5 GiB 且通知解除后恢复。report.json 中的 accepted 代表 NAS 接受了最近一次上报。
- Mac 客户端的连接错误可从 launch.log 和 Tailnet 排查。401 表示设备 ID 或密钥无效。403 表示控制台缺少拥有者身份或主机名不匹配。
- 无活动历史时，先确认 Mac 的 ActivityWatch 有记录，再检查 Syncthing 配对、NAS 上的 sync.db 及 activity-import 日志。首次看到历史可能需要数分钟。
- Beszel 无容器指标时，检查 docker-stats 的 Unix 套接字、Docker 组和日志。Agent 使用指标代理。
