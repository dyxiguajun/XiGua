# 上游候选索引

元数据于 2026-12-02 查询。保留仓库、接口、采用方式及下一项试验，方便按新证据更新结论。

| 上游 | 调查读到的线索 | 优先级与接入方法 |
| --- | --- | --- |
| [Paseo](https://github.com/getpaseo/paseo) | 检查了 `f4a6d78` 的 agent provider 源码、Codex 测试和 daemon 架构。测试覆盖 `CODEX_HOME` 与恢复，Windows CLI 支持 `import` 和 JSON | P0。先做会话接续试验，再核对已经运行的桌面会话能否接管 |
| [Paseo Hub](https://github.com/getpaseo/hub) | 检查了 `2b7f809` 的发行布局，独立 Docker 服务及文档。文档要求 PostgreSQL 并连接设备端 daemon | P2。任务派发在只读会话体验稳定后评估 |
| [Happier](https://github.com/happier-dev/happier) | 活跃的 MIT 候选，适合比较自托管移动端接续 | P1。与 Paseo 使用相同受控会话做对比 |
| [AgentMonitor](https://github.com/Ericonaldo/AgentMonitor) | 仓库 API 未返回可确认的许可证 | P2。只做功能调研，核实授权再考虑移植 |
| [CodexBar](https://github.com/steipete/CodexBar) | MIT，`Sources/` 下的采集器及 CLI 文档提供 macOS 对照 | P1。比较 JSON 采样、窗口与授权来源 |
| [Cockpit Tools](https://github.com/jlcodes99/cockpit-tools)、[CC Switch](https://github.com/farion1231/cc-switch) | 现有多实例环境和供应商管理候选 | P1。首先验证多配置目录，优先使用官方 CLI 或公开导出 |
| [ccusage](https://github.com/ryoppippi/ccusage) | MIT 的本地日志用量工具 | P1。验证本地 Token 统计，单独标明数据来源和覆盖率 |
| [OpenUsage](https://github.com/janekbaraniewski/openusage) | MIT、多供应商候选 | P1。通过经授权的接口核实供应商覆盖、导出和数据保留 |
| [Homepage](https://github.com/gethomepage/homepage)、[Glance](https://github.com/glanceapp/glance)、[Homarr](https://github.com/homarr-labs/homarr) | Homepage 已部署，Glance 的 Custom API 模板已实机运行，Homarr 作为可视化布局候选 | P0 对比现有 Homepage 与 Glance，P2 核查 Homarr 布局和手机端 |
| [Wallos](https://github.com/ellite/Wallos)、[Renewlet](https://github.com/zhiyingzzhou/renewlet) | GitHub 树已核对 Wallos 的 Docker 和 API 目录，Renewlet 有 Docker Compose 与 packages | P1。对照续费、试用期、提前提醒和时区 |
| [Vikunja](https://github.com/go-vikunja/vikunja)、[Donetick](https://github.com/donetick/donetick) | Vikunja 已实测循环任务，Donetick 是待比较的周期事项候选 | P0 任务来源。先验证手动周期规则和导出 |
| [ActivityWatch](https://github.com/ActivityWatch/activitywatch)、[Beszel](https://github.com/henrygd/beszel)、[Gatus](https://github.com/TwiN/gatus) | XiGua 已有现成集成与部署配置 | P0。复用现有接口并只取所需聚合指标 |
| [Awesome Selfhosted](https://awesome-selfhosted.net/)、[Awesome Agent Clients](https://github.com/arach/awesome-agent-clients) | 下一轮扩大候选范围的入口 | 先补已有会话识别与续费时间模型上的缺口 |
