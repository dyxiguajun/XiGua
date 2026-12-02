# 上游回归验证

本轮 fixture 只运行固定版本的纯聚合函数，无服务启动、凭据、生产请求或付费探针。下列源码保留原项目许可。复测用 Python 3.10+，分别下载原始文件（不要修改换行），再传给脚本。

- [LiteLLM v1.103.2，f69b210 完整源码文件](https://raw.githubusercontent.com/BerriAI/litellm/f69b2103dfc0f7a41f65555fd66df05274584e5a/litellm/proxy/health_endpoints/_health_endpoints.py)
- [LiteLLM v1.106.0，955bdaa 完整源码文件](https://raw.githubusercontent.com/BerriAI/litellm/955bdaafa8b72b2b6ff728048f272fbc06049f63/litellm/proxy/health_endpoints/_health_endpoints.py)

    python experiments/control-center/verify_litellm_health.py old.py new.py

| fixture 输入 | v1.103.2 | v1.106.0 |
| --- | --- | --- |
| 同名、分别带有效 ID，A 健康 B 失败 | 两个 ID 都得到一条健康和一条失败 | 各自正确归属 |
| 同名，回执带未知 ID | 两个部署均得到健康结果 | 丢弃未知 ID |
| 同名，回执无 ID | 两个部署均得到健康结果 | 仍对两个部署计数 |

本测试复现历史功能缺陷，并核对修复覆盖边界。它没有运行 HTTP 网关、真实供应商或持久化层。New API 当前 [main 固定源码](https://github.com/QuantumNous/new-api/blob/16369071a17e9a34615d5fb6068a215ef25bd6c6/controller/channel-test.go) 与 [PR head](https://github.com/QuantumNous/new-api/blob/bcf9aedd90fda21e442c050ef788cc3bd8b493d2/controller/channel-test.go) 进行了静态对照。前者仍按测试模型别名推断，PR 分支新增先解析映射的逻辑。PR 包含 Go 测试，本机没有 Go 工具链，本轮未执行。

## 下一批可移植用例

用同一个本地假上游和固定时间源比较 New API、LiteLLM 与候补网关。记录项目、commit、构建配置、用例、实际/预期、样本数与验证级别。将端口、网络出口、费用和请求数限制在隔离环境。

| 用例 | 输入与验收 |
| --- | --- |
| E01 提前重置 | 同帐号输入陈旧快照、重复的新边界 0–1%、随后 2%。拒绝单个瞬态低值，接受满足证据规则的真实新窗，并显示取得或拒绝的原因。试另一帐号同显示名和进程重启。 |
| E02 归属 | 两个同名部署一成一败。逐一检查缺失及未知 ID、别名变更、关闭再启用。归属不能从显示名推断。 |
| E03 协议 | 合成租用模型别名映射到不同能力，验证探针与真实任务用一致的端点；校验显式协议、流式工具往返和 HTTP 成功载荷里的语义错误。 |
| E04/E05 账单 | 同一逻辑请求从代理与客户日志重复到达，其中别名不同，只有一条结算。另测失败、重试、缓存创建和现金单位，不把错误响应缓存为零余额或无限额度。 |
| E07 健康预算 | 生成类能力不参与常规探针；十次刷新不超出显式预算。测试并发争用最后一个额度单位、取消后的预留释放和崩溃后的对账。 |
| E08 导入与共池 | 同一资源重复导入和两凭据共享余额池。断言数据隔离、去重和授权不足时停留隔离阶段。 |
| E09 恢复与撤销 | 在隔离测试库使用合成租约。版本升级后验证暂停新调用、撤销回执和重启恢复。未确认撤销的条目标为待核。 |

安全项只验证防御控制和拒绝行为，使用隔离环境、合成记录和已批准的接口；记录策略结果，不运行历史漏洞利用流程。
