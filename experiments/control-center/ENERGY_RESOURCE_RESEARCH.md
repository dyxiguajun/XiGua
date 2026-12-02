# 数字能源研究

核对日期 2026-12-02（America/Los_Angeles）。本文件追加到 AI Farm × Progress 实验，用于比选组件及设计验证顺序。现有 [实验路线](RESEARCH.md) 继续有效。

## 首轮组合

Progress 负责只读额度和到期视图，沿用现有配对与 Codex App Server 接口。AI Farm 只接收资源状态及脱敏证据。网关先用独立测试实例对比 New API 和 LiteLLM。若目标是导入多个账号，All API Hub 与 Keycall 分别试验不同接收路径。用量、身份和预算的事实源单独标记，数据库和生产拓扑继续开放。

| 阶段 | 候选与证据 | 采用边界 |
| --- | --- | --- |
| 发现 | [Models.dev](https://github.com/anomalyco/models.dev) 提供模型目录，[Free LLM API Hub](https://github.com/pacocartones/free-llm-api-hub) 整理免费或试用来源。仓库及 MIT 元数据已核对。 | 目录条目只做候选和标称信息。按供应商条款及授权账户复核有效期与额度。 |
| 接收与余额 | [All API Hub](https://github.com/qixing-jk/all-api-hub) 声明支持余额、用量、渠道管理，AGPL-3.0。[Keycall](https://github.com/shehuphd/keycall) 声明支持验证既有密钥与列模型，MIT。[APIManager](https://github.com/zhalice2011/api-manager) 声明能导入 All API Hub，未核明可复用许可证。 | 先验证只读识别及手工确认。自动签到、自动发钥匙与跨站账号共享不进入首轮。导入格式兼容不是 Fork 证据。 |
| 网关 | [New API](https://github.com/QuantumNous/new-api) AGPL-3.0，[LiteLLM](https://github.com/BerriAI/litellm) 需按所用目录与固定版本核对许可。[Metapi](https://github.com/cita-777/metapi) 与 [OmniRoute](https://github.com/cheaper-inference/OmniRoute) 的 GitHub 元数据均为 MIT。 | 前两项优先参加同一验收。后两项作为发现/故障转移对照，默认展示真实上游并将未知转移判为未通过。仓库元数据不证明安全、维护承诺或兼容性。 |
| 生命周期 | [TokenTimer](https://github.com/tokentimerch/tokentimer-core) 声明支持到期管理，许可待逐项确认。[KeyLedger](https://github.com/riptideslabs/keyledger) 是 MIT 库存 TUI，可参考现成字段。[OpenBao](https://github.com/openbao/openbao/blob/main/website/content/docs/concepts/lease.mdx) 文档支持租约续期与撤销。 | 第三方订阅、合同期限和 OpenBao 可控制的租约分开记录。优先复用已有私有保险库。 |
| 跨行业 | [InvenTree](https://github.com/inventree/InvenTree) 可参考登记、批次追踪和库存流水。[OpenCost](https://github.com/opencost/opencost) 可参考成本分摊和时间窗。 | 复用批次/流水/分摊思路。单用户试点先测实际需要，再考虑新增常驻系统。 |

## 生命周期与数据

发现 → 导入 → 隔离 → 验证 → 评估 → 入库 → 部署准备 → 激活 → 使用 → 监控 → 再评估 → 暂停/恢复 → 到期归档。

- 区分资源、凭据引用、部署、额度池、额度窗、用量事件、验证记录。多个凭据允许指向同一额度池。无法确认是否共池时，界面不把剩余额度相加。
- 身份键采用供应商稳定 ID 与账户作用域，部署健康按网关内稳定部署 ID 归属。显示名便于查找。入库采用可重试的幂等键，导入预览显示将新建、合并或待核对的项目。
- 保留 observedAt、sourceUpdatedAt、expiresAt、resetAt、freshness。到期、预估重置和实际刷新分别建模。失败读数保留最近可信值及其陈旧标签。供应商回执与本地估算并列。
- 激活前核验允许的数据范围、协议能力、费用授权和到期时间。未知状态留在待确认。对已获授权的资源按用户额度、优先级和生命周期调度。需要跨项目的私密代码或会话时单独验证接收方授权。
- 预算对同一额度池做原子预留，按供应商回执结算。请求表记录逻辑请求、尝试和用量事件的区别。费用或隔离规则异常时暂停新任务，保留审计和恢复入口。
- 控制面板使用脱敏快照与证据链接。凭据保存在已有保险库或私有配置。导入的元数据按不可信输入处理，网络访问受批准的目的地和部署隔离策略约束。原始密钥、私密会话与实际账单数据留在授权范围内。

下一步以 [缺陷矩阵](CROSS_PROJECT_DEFECT_MATRIX.md) 和 [回归验证](UPSTREAM_REGRESSION_TESTS.md) 为闸门。模型能力与身份评估见 [评估研究](RESOURCE_EVALUATION_RESEARCH.md)。
