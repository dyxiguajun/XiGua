# 远端核对与路线

## 现有项目

| 服务 | 证据 | 当前判断 |
| --- | --- | --- |
| AI Farm | [公开控制台](https://home.dyxiguajun.dpdns.org/ai-farm/)及[企划](https://home.dyxiguajun.dpdns.org/ai-farm/plan.html)，[XiGua 77fcf82](https://github.com/dyxiguajun/XiGua/tree/77fcf824be9a926cea6a3296fa00141dcd20879a/homepage/public/ai-farm) | 独立静态 HTML、样式和浏览器脚本。源码可验证筛选、主题和样例审批，未发现设备或 Agent 后端连接。 |
| Progress | [公开仓库 1bd11cc](https://github.com/dyxiguajun/Progress/tree/1bd11cc)，本地完成构建并启动 desktop | React/Vite 卡片前台，浏览器工作区和设备保险库，支持导入导出与 PDM HTTP 模块。其 Node 代理已有 Codex App Server、SSE 与设备配对实现。 |
| NAS | 私有仪表盘；XiGua 的 Compose 和 Gatus 配置 | Homepage 已运行，能显示 Gatus 摘要。私有 Progress 能打开，当前浏览器工作区为空。旧任务预览根路径返回 404，Compose 中服务运行。生产 Progress 的镜像提交与私有浏览器数据尚待核实。 |

Progress 的 `scripts/codex-agent.mjs` 直接调用 `account/rateLimits/read`，实测其 HTTP 用量接口返回真实窗口和重置时间。带 `X-Progress-Client: usage-v1` 的请求可在本机读取该端点。公开静态站与本机代理是不同部署形态。可参考 [Codex App Server](https://developers.openai.com/codex/app-server) 和 [PDM 规范](https://github.com/dyxiguajun/Progress/blob/1bd11cc/docs/PDM.md)。

## 两条可落地路线

| 路线 | 具体做法 | 性价比与取舍 |
| --- | --- | --- |
| 保留 Progress，接续现有 NAS Homepage | Progress 继续负责额度和个人卡片，Homepage 汇总服务及工作入口。将 Windows 只读视图通过现有 Progress 配对机制或独立的认证接口提供给 NAS，先做副本验证。会话操作交给选定客户端。 | 增量最小，已有浏览器布局和数据可保留。要核实快照能否支持状态、过期与不同会话实例，Homepage 交互有限。 |
| 采用 Glance 聚合，保留专用数据源 | 用已运行的 Glance 配置聚合 Progress 代理、会话元数据和 Gatus，周期事项可以由 Vikunja 提供。Progress 仍可作为专用卡片入口。 | 单页聚合已在 Windows 验证，适合验证展示需求。引入独立面板后，要额外维护登录、配置、可访问性及数据权限。 |

优先推进第一条，第二条保留作对照。会话管理的第一道验收线是判断用户已有会话是否正在运行、等待输入或等待审批。实验中的新 App Server 实例能读到最近历史，但返回 `notLoaded`。下一次测试要在独立 `CODEX_HOME` 中用可丢弃会话比较首次导入、重连、等待输入与审批事件，再用第二个 Cockpit 实例验证相同会话 ID 和不同数据目录的隔离。OpenCode + Kimi、Luna、macOS 及移动端审批需各自验证。

## 统一时间事件

让任务与订阅的原系统保留写权限。视图以来源和稳定外部 ID 去重，记录目标时间、时区、最后确认时间和状态。配额窗口以重置时间为准；续期窗口与最终到期分开；房租等周期规则在来源里计算下一次发生时间。配额时间到达后等待供应商刷新。已到期事件需要保留历史或可追溯来源。

交接中提到的域名日期、房租和租约仅排入核实清单。在供应商页面或合同确认以后再录入。Panda Mobile 保持待确认。

## 部署、数据和回滚

- Windows 和 macOS 拥有各自的会话与登录状态。NAS 拥有容器配置、健康监控和聚合入口。用户的 Progress 工作区由现有客户端导出，周期数据由选定任务或订阅服务持有。
- NAS 试点使用独立 Compose 名称、环境文件、端口及数据目录。将采集快照置于私有网络，手机先只读。远程写入、任务派发和审批分别验收。
- 在升级前保存 Progress 导出、Vikunja SQLite 一致性备份、部署清单与镜像版本。用恢复副本验收后再切换路由，回滚时恢复前一版本路由。
- 下一轮交接从本实验开始：比较 Paseo 和 Happier 的已有会话接续，用两套 Codex 目录做盲测；对 Progress 设备配对完成 Windows 到手机端的只读验证；用真实合同或订阅来源确认一条周期事项；决定是否需要 Glance 常驻。
