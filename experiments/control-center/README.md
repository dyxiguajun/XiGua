# AI Farm × Progress 本地实验

这个工作树从 XiGua 的 `77fcf82` 建立。Glance 提供现成前台，本机 Progress 提供真实 Codex 配额，轻量 Node.js 服务读取 Windows 指标和最近的 Codex 会话。打开 [本地控制中心](http://127.0.0.1:18772/)。

## 重启实验

1. 获取 [Progress](https://github.com/dyxiguajun/Progress/tree/1bd11cc)，用 Node.js 22.12+ 和 pnpm 执行 `pnpm install --frozen-lockfile`、`pnpm desktop`。保持同一 Windows 用户的 Codex 已登录。默认监听 `127.0.0.1:5180`。
2. 从 XiGua 实验工作树根目录运行 `node experiments/control-center/bridge.mjs`。本机需要已安装的 Codex CLI。
3. 下载 [Glance v0.8.8 官方 Windows 版](https://github.com/glanceapp/glance/releases/tag/v0.8.8)，仍在工作树根目录运行 `glance.exe -config experiments/control-center/glance.yml`。停用时关闭相应实验进程即可。
4. 可选的 Vikunja 循环任务实验在 `127.0.0.1:18773`。用 [官方 Windows 版](https://github.com/go-vikunja/vikunja/releases/tag/v2.8.0)，设置 `VIKUNJA_SERVICE_INTERFACE` 为 `127.0.0.1:18773`，将 `VIKUNJA_DATABASE_PATH` 与 `VIKUNJA_FILES_BASEPATH` 指向独立实验目录。示例工单只用于验证循环规则。

Glance 和 Windows 数据服务使用回环地址。默认端口写在实验配置中，如需调整 `FARM_BRIDGE_PORT` 或 `PROGRESS_PORT`，同步修改 Glance 对应 URL。页面显示本机数据，请在所属 Windows 电脑上打开。

## 后续接手

- [远端核对与决策](RESEARCH.md)
- [上游候选索引](UPSTREAM_CATALOG.md)
- [能力与验证矩阵](FEATURE_MATRIX.md)
- [许可证核对](LICENSE_REVIEW.md)
- [数字能源研究](ENERGY_RESOURCE_RESEARCH.md) · [跨项目缺陷矩阵](CROSS_PROJECT_DEFECT_MATRIX.md) · [模型与资源评估](RESOURCE_EVALUATION_RESEARCH.md) · [上游回归验证](UPSTREAM_REGRESSION_TESTS.md)
