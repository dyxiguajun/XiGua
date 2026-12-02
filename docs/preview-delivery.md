# 阶段预览交付

功能可体验且构建与基础测试通过后，为 NAS 发布独立预览。交付中提供 Mac 浏览器可访问的实际网址、最新提交、更新时间、简短改动与已验证的数据来源。尚未合并的功能分支可以单独发布。

优先使用现有 Compose、反向代理和 Tailnet HTTPS，复用已保护的 Cloudflare Access 入口时先验证身份边界。公网正式站保持独立的发布、检查及回滚流程。通过 ai-crew-sync 登记负责的项目、端口和代理路径，更新共享预览索引。按各服务自己的发布锁更新预览，并保留上一版本。

AI Farm 的 NAS 工作台运行在独立的 Compose 项目。前端通过 Tailscale Serve 的身份头核对账号白名单。Windows 和 Mac 采集器保持本机回环采集，并使用各自的 bearer 向 NAS HTTPS 上报。采集摘要只包含状态、时间、额度窗口、项目标签和脱敏会话标识。Windows 默认不上传标题。设备每 60 秒上报。距成功采样达到三个周期后标记过期，继续显示最后一次真实读数和采样时间。受保护的 NAS SQLite 保存最后一次有效快照，服务重启也保留。

## 部署约定

- `experiments/control-center/live/compose.preview.yaml` 使用 NAS 回环 `19884`。预览入口为 Serve `9454`。验证端口空闲，保留现有 Serve 配置。
- 将 Compose 文件放在专用项目目录，`current` 指向版本目录。版本目录包含 `bridge.mjs`、`live/` 和 `engine/progress-lifecycle.mjs`。保留版本目录以供回滚。
- 将 HTTPS 起源、获准 Tailnet 账号和设备密钥保存在部署目录的 `private/`。配置 `FARM_PREVIEW_ORIGIN` 和 `FARM_PREVIEW_USERS`。每台设备使用独立密钥，`private/keys` 和 `data` 由容器运行身份读取。令牌由当地安全通道交付。
- Windows 本机启动时配置 `FARM_COLLECTOR_TARGET` 为 NAS 的 `/api/collector`，`FARM_COLLECTOR_TOKEN_FILE` 为受保护的设备令牌。每分钟发布一次，本机工作台仍通过回环访问。已有本机工作台进程可继续运行，另以相同环境启动 `node experiments/control-center/live/publisher.mjs` 即可上报。整合模式与独立模式使用其中之一。
- 发布后检查容器健康、Tailnet 可访问性、未经授权的采集请求被拒绝，以及收到 Windows 与 macOS 的真实快照。在各自预览入口或统一索引记录验证结果。

## Windows 采集恢复

本机 Windows 预览使用当前用户的任务计划程序任务 XiGua AI Farm Windows Collector。触发器为该用户登录，权限级别为 Limited。上报进程继续使用本机采集接口。若窗口启动顺序导致本机 Progress 或预览还未监听，它可以调用现有 Progress 的 CodexAgent 和本机 Codex 会话读取。

在 Windows PowerShell 中手动恢复。任务未就绪时可以使用同一份本机配置做一次真实采样。环境文件只指向受限令牌文件，令牌正文不应出现在命令行。

    Start-ScheduledTask -TaskName 'XiGua AI Farm Windows Collector'
    Get-ScheduledTask -TaskName 'XiGua AI Farm Windows Collector' | Select-Object TaskName, State

    node --env-file="$env:LOCALAPPDATA/XiGua/ai-farm-center/publisher.env" experiments/control-center/live/publisher.mjs --once

在设备卡确认最后成功采样时间推进，并等待下一个 60 秒周期确认持续上报。重新启动 NAS 预览无需重新创建 Windows 任务。
