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

## AI Farm 私有工作台

在 Node.js 22.13+ 上运行 Node 服务，然后打开本机工作台。HTTP 监听固定在回环地址，供当前电脑私有预览使用。

    node experiments/control-center/live/server.mjs
    http://127.0.0.1:18774/

已有 Progress 本机版可以继续使用。工作台定期读取它的 Codex 额度，历史采样按账户和额度窗口分开存储，采集保留 30 天。重置倒计时到达后会等待 Progress 刷新。Codex 会话列表提供标题、状态和工作目录名称。独立 App Server 读取到的历史会话显示为历史记录，正在运行的状态取自实际报告。Paseo 可接入同机的独立 daemon，工作台只使用只读的 `paseo ls -g --json`。

| 可选环境变量 | 设置 |
| --- | --- |
| FARM_CENTER_PORT | 私有工作台端口，默认 18774 |
| FARM_CENTER_DATA | SQLite 存放目录，默认位于当前用户 LocalAppData 或用户数据目录 |
| PROGRESS_PORT | Progress 本机端口，默认 5180 |
| FARM_PASEO_CLI / FARM_PASEO_PORT | Paseo v0.18.2 的 Node CLI 入口与本机 daemon 端口，默认 6767 |
| FARM_VIKUNJA_TOKEN / FARM_VIKUNJA_PORT | 当前账号的只读任务令牌和 Vikunja 端口，默认 18773。读取前 150 条任务中有日期的未完成事项 |
| FARM_PROGRESS_ENGINE | Progress lifecycle-manager 分支编译后的只读周期引擎的绝对路径 |
| FARM_GATEWAY_PORT / FARM_GATEWAY_TOKEN | 本机 OpenAI 兼容网关端口及可选令牌 |
| FARM_DEVICE_LABEL | 界面显示的本机设备标签 |

### Progress 周期与数字能源

可在 Progress 的控制面板导出 `progress/lifecycle-items/v1` 文件，再从工作台的时间线选择导入。每次导入更新本机快照。工作台使用原有 Progress 时间规则展开未来 90 天，并保留验证级别和时区。付款、关闭等处理历史仍以 Progress 为准。可从包含 `codex/lifecycle-manager` 最新本地跟踪引用的 Progress 仓库，用其已有 TypeScript 依赖编译源文件：

    $engineHome = Join-Path $env:LOCALAPPDATA 'XiGua/ai-farm-center'
    New-Item -ItemType Directory -Force $engineHome | Out-Null
    git show origin/codex/lifecycle-manager:src/core/lifecycle.ts | Set-Content -Encoding utf8 (Join-Path $engineHome 'progress-lifecycle.ts')
    node --input-type=module -e 'import ts from "typescript"; import {readFileSync,writeFileSync} from "node:fs"; writeFileSync(process.argv[2],ts.transpileModule(readFileSync(process.argv[1],"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText)' (Join-Path $engineHome 'progress-lifecycle.ts') (Join-Path $engineHome 'progress-lifecycle.mjs')
    $env:FARM_PROGRESS_ENGINE = Join-Path $engineHome 'progress-lifecycle.mjs'

数字能源的授权确认、启用和停用只管理本机登记状态。密钥留在已配置的网关和进程环境。查询供应商目录时，后端下载 Models.dev 的公开目录，只在本机按供应商匹配。手动检查本机网关只请求 `GET /v1/models`，每分钟最多一次。目录声明、网关报告、模型身份和实测能力分别解释。首版未连接自动路由或生成探针。

    node --test experiments/control-center/live/center.test.mjs

### 额度影子调度

从「数字能源」查看 Codex 多窗口约束、重置确认、设备及活动状态。Tailnet 授权入口通过同源 GET /api/quota-shadow 读结果。现有采集器继续从真实设备上报，用户活动和可信执行任务源缺失时分别显示未知与未配置。

NAS 私有预览按发布目录管理已签入的代码。将策略仓库指定 Git 提交的 `quota-policy/` 和 XiGua 提交的 `live/`、`bridge.mjs` 放到新发布目录，沿用当前 `engine/`。以 NAS 现有管理员身份执行 `live/publish-quota-preview.sh <新发布目录名> <预期当前版本>`。脚本复用 `publish.lock`、现有 Compose 和缓存镜像，校验健康状态并在失败时回到前一发布。Python 策略仅监听 NAS 回环地址，复用 AI Farm 的浏览器认证。

### 任务池业务接口

AI Farm 的任务、授权与历史写在既有私有 `center.sqlite`。ai-crew-sync 继续协调工程交接和发布。任务池独立于 Radar 的待获取事项。

- `GET /api/backlog` 返回 `schemaVersion`、`executionEnabled` 与 `tasks[]`。`?archived=1` 可包含归档项。
- `POST /api/backlog` 接受任务规格。必填 `title`、`project`、`instructions`、`authorizationScope`、`acceptance`。可选 `requestId` 支持安全重试，`deviceId`、`poolId`、`dependsOn`、`modelTier`、`priority`、`tools`、`estimatedUsagePercent`、`maxCostUsd`、`notBefore`、`interruptible`、`recovery` 与 `durationSeconds`。
- `GET /api/backlog/{id}` 同时返回状态历史。`POST /api/backlog/{id}/{action}` 带当前 `revision`。授权 action 为 `authorize`，需要 `confirm: true`。暂停、恢复、移交和验收的 action 分别为 `pause`、`resume`、`handoff`（带 `worker` 和可选 `note`）、`accept` 与 `reject`。恢复进入草稿，等待再次授权。`archive` 隐藏已关闭的事项。
- `GET /api/quota-shadow` 返回同一任务 ID 的建议及原因代码。池诊断、用户活动、Agent 活动、设备采集和任务状态按各自的观测口径显示。
- `POST /api/collector/activity` 需要该设备的现有采集凭据。发送版本 1、来源、粗粒度状态及时间。Mac 采集在本机判断 HID 输入并支持 ActivityWatch AFK 回退，Windows 可使用本机 ActivityWatch。过期样本保持未知。

浏览器请求沿用 `X-XiGua-Farm: v1`、Tailnet 许可及同源要求。任务授权绑定完整规格与版本。

### 受控 macOS Worker

自动派发默认为关闭。安装独立设备密钥后，操作者可在已授权任务上明确启动，`POST /api/backlog/{id}/start` 带当前 `revision`、`confirm: true`。对于新鲜且明确为活动中的用户状态，可在该次手动请求里显式勾选 `allowWhileActive`。未知或过期的活动、额度、Worker 和依赖仍阻止领取。启动请求十分钟后失效。

`pilot-worker.mjs` 是显式指定任务的一次性适配器，执行由原生 Codex CLI 的结构化事件和会话恢复提供。它只接受本机配置中批准的任务 ID、指令摘要、独立仓库和固定绑定的订阅池。浏览器不能指定目录路径或写入设备配置。专用凭据只用于注册状态、领取、续约及提交。启动后在隔离 Worktree 中运行，进程退出现有会话 ID 与结果在设备本地保留。NAS 保存执行检查点、历史和确定性验收结果。断线停止进程，有效租约失效后任务进入中断。原会话恢复需要原 Worker、本机记录、重新授权和新的可用策略判断。

这个私有试点的确定性验收只接受固定的 `RESULT.md` 内容和未变更的 Git 基线。其他项目和 Windows Worker 继续等待验证。

### 资源登记和鉴定

`GET /api/resources` 返回已登记资源、费用及授权范围、网关配置、已观测协议和证据。登记支持 `protocol`、`billing`、`authorizationScope`、`quotaNote` 和 `expires`。返回结果记录声明身份、网关返回的模型标识、确定性检查和实际 token 用量。模型真实身份保持未核验。

`POST /api/resources/{id}/probe` 只读取模型名单。`capability` 支持 Chat Completions、Responses、Messages，分别验证固定短文本、结构化 JSON 或工具调用格式。启用该接口要求管理员已将网关限制在零额外费用资源并设定 `FARM_GATEWAY_ZERO_COST_EVAL=1`，资源本身具备明确的预付范围，而且操作者确认 `requestLimit: 1`、`maxCostUsd: 0`。服务不会自动发送生成请求。工具调用检查只验证模型输出格式。任务推荐仅列出近期通过适用测试的资源。

`retire` 会暂停后续探测与任务匹配。`revalidate` 需重新确认有效期、授权与费用范围，并等待独立网关探测。历史证据保留，恢复前的结果不会重新激活资源。任务规格可通过 `POST /api/backlog/{id}/edit` 更新，带完整规格和当前 `revision`，原授权随之失效。已保存运行会话的任务保留原规格。

本轮继承 Models.dev 的已声明模型目录、Windows 的网关及费用缺陷矩阵和现有授权网关接入。Keycall 提供接口识别参考，Promptfoo 的确定性断言用于能力鉴定设计。Worker 使用本机 Codex CLI，领取与回传沿用 Worker 协议草案的所有权约束。可恢复检查点以本机 Codex 持久会话文件为准，Worker 也会先核实 MCP 已禁用。

参考 [Keycall](https://github.com/shehuphd/keycall) · [Promptfoo 确定性断言](https://www.promptfoo.dev/docs/configuration/expected-outputs/) · [Models.dev](https://models.dev)。

已配置的本地试点允许用 `pilot-worker.mjs <本地配置> <明确任务 ID> --wait-for-start` 在 Mac 上预备一次。最多等待十分钟，只有网页对同一任务记录了明确启动、策略重新允许且设备绑定复核通过时才执行。默认命令只尝试一次，`--report-only` 只上报设备能力。Windows 现有采集器可在本机 ActivityWatch 已运行时，通过 `FARM_ACTIVITYWATCH_PORT` 启用独立 AFK 状态上报，额度采样的 60 秒间隔和 180 秒过期阈值仍沿用原配置。
