# 跨项目缺陷矩阵

证据级别包括用户报告、上游 PR/发布记录、源码复核、本轮实测。未知版本或未知结果保持未知。本轮仅动态执行了 LiteLLM 的纯聚合函数。证据日期 2026-12-02。

| 编号 | 缺陷、触发与影响 | 修复与已有测试 | 跨项目核对状态 |
| --- | --- | --- | --- |
| E01 | CodexBar v0.48.1 报告同账户提前重置、credit 不变时旧快照被保留。v0.55.1 再次报告 0–1% 不更新而 2% 能发布，具体内部谓词未定。 | [报告 #2790](https://github.com/steipete/CodexBar/issues/2790)；首个[修复 #3177](https://github.com/steipete/CodexBar/pull/3177)合并提交 0a1aa535，已包含在 v0.55.1；[复报 #3248](https://github.com/steipete/CodexBar/issues/3248)由[修复 #3851](https://github.com/steipete/CodexBar/pull/3851/files)随[合集 #3867](https://github.com/steipete/CodexBar/pull/3867)闭合。补丁含 Swift 测试，首个发布该补丁的 tag 暂未核定。 | Progress 读取实际额度窗口，待测缓存协调；CC Switch v3.17.0 的失败缓存修复与此相邻，触发机制不同。 |
| E02 | LiteLLM v1.103.2 按同名模型归属健康记录，两个稳定 ID 的结果可互相污染。 | [报告 #44154](https://github.com/BerriAI/litellm/issues/44154)有重开历史；[#44982](https://github.com/BerriAI/litellm/pull/44982)合并提交 a6b5959。v1.106.0 实测准确按 ID 归属、丢弃未知 ID；无 ID 时仍按同名范围记账，不能声称覆盖所有输入。 | New API 与 OmniRoute 的同名部署待跑同一合成场景。见[运行脚本](verify_litellm_health.py)。 |
| E03 | New API 渠道测试在别名映射前猜协议，导致健康判断和实际路由不一致。受影响首版未核定。 | [#4492](https://github.com/QuantumNous/new-api/pull/4492)仍开放且未合并。PR 包含 controller/channel_test_internal_test.go，覆盖先映射、Codex 默认路径；未跑 Go 集成。 | CC Switch 的桥接有 [2xx 内嵌失败](https://github.com/farion1231/cc-switch/blob/main/docs/release-notes/v3.17.0-en.md)的同类后果，机制不同；LiteLLM Responses/Messages 资格测试待跑。 |
| E04 | CC Switch 缓存写入重复计价；用量查询失败的结果曾被缓存为数据。影响首版未知。 | [v3.17.0 发布说明](https://github.com/farion1231/cc-switch/blob/main/docs/release-notes/v3.17.0-en.md)声明修复，并提到 schema v13 更新。单独修复提交和实测尚未核对。 | Progress 与网关都需检查失败后是否污染既有数值以及缓存计费字段。 |
| E05 | CC Switch 路由映射让同一逻辑请求以不同模型名重复记账。 | [v4.0.25](https://github.com/farion1231/cc-switch/blob/main/docs/release-notes/v4.0.25-en.md)提到 [#7643](https://github.com/farion1231/cc-switch/pull/7643)，也感谢 [#8878](https://github.com/farion1231/cc-switch/pull/8878) 的关联方案。尚未核定最早修复版本和回归执行结果。 | 统一用量账本须用逻辑事件与供应商回执去重，别名改变时仍应归并。 |
| E06 | LiteLLM 历史授权与网络访问缺陷，影响与部署暴露面相关。 | [原始研究](https://research.checkpoint.com/2026/when-llm-gateways-go-wrong-findings-from-litellm/)在 v1.77.7 观察到问题，报告称在 v1.83.9 修复该批问题。上线应核对所部署镜像的[上游安全公告](https://github.com/BerriAI/litellm/security/advisories)。本轮只做防御性核对。 | 所有导入器和网关都需要最小权限、隔离、出站限制与凭据日志脱敏。 |
| E07 | LiteLLM 有健康检测触发商业生成费用的用户报告，报告指向 v1.106.3。 | [#49089](https://github.com/BerriAI/litellm/issues/49089)为用户报告。修复及版本待核。 | 健康轮询应首先测请求总数。昂贵能力用专设低预算探针。 |
| E08 | All API Hub 导入需要 user-id 的兼容站时报告模型发现返回 401。 | [#612](https://github.com/qixing-jk/all-api-hub/issues/612)提供互操作案例。影响与修复版本未确认。 | APIManager 可导入 All API Hub，需用测试账户确认遗漏的授权字段是否可被识别并阻止错误激活。 |
| E09 | OpenBao 用户报告升级到 v2.5.0 或以后租约撤销失败。 | [#2536](https://github.com/openbao/openbao/issues/2536)为用户报告，待核验版本、修复和升级回归。 | 外部订阅过期、停止自动路由和凭据确实撤销应分别验收。 |

补充待测风险包括同池并发预算、拒绝降级、假模型列表、取消或超时后的结算、重复导入、虚假绿色状态。上述项目存在与否需用固定版本和同一测试输出来判断。
