# 资源评估与模型验证

## 分开计量

| 维度 | 记录与判据 |
| --- | --- |
| 标称身份 | 请求别名、服务声明、真实路由和响应 metadata 分开保存。metadata 是声明类证据。 |
| 可获得证据 | 官方签名/可验证证明、带版本的官方对照、重复的统计行为证据、未知。区分权重身份与行为相容。 |
| 任务能力 | 用小型合成任务验证结构化输出、工具参数、流式工具回执、取消和错误传播。SSE/工具声明与完整 Agent 往返分开计分。 |
| 稳定性 | 保存成功率、样本数、时间、延迟、失败类与具体部署。样本不足标为未知。 |
| 兼容性 | 按实际客户协议测 Chat Completions、Responses 或 Messages。记录串接路径、二次工具回传及降级与故障转移证据。 |
| 额度和成本 | 分开保存供应商余额、代理估计、使用限制、剩余额度、重置及到期。拒绝把别名和共享池重复计数。 |

## 来源与使用方式

- [LLM API Audit 论文](https://arxiv.org/abs/2504.04715) 与 [代码](https://github.com/sunblaze-ucb/llm-api-audit) 提供替换审计研究。可信执行环境证明和黑盒抽样分属不同证据层。
- [LLMmap](https://www.usenix.org/conference/usenixsecurity25/presentation/pasquini) 是主动行为指纹参考。仅对已授权的资源分析响应，记录参考族、样本覆盖与配置差异。可排除部分候选，不能据此证明精确权重。
- [KBF](https://arxiv.org/abs/2605.29524) 用稳定知识边界进行校准。[低成本 Relay 审计](https://arxiv.org/abs/2610.37086) 报告五道探针共 250 次请求，配置变化也可能拒绝原模型。[单 token 指纹](https://arxiv.org/abs/2607.10252) 仍需要重复查询来估计分布。预算以总请求和输入输出 token 核算，单条输出短不能推算总成本。
- [Real Money, Fake Models](https://arxiv.org/abs/2603.01919) 提供中转服务的行为比较视角。其样本结论不应外推到未被测试的供应商。
- [Model Fingerprint](https://github.com/okyssta/model-fingerprint)、[Model Verify](https://github.com/bwgao/model-verify) 的 MIT 元数据已核对，先将提供的能力证据拆分比较。[LLM FP](https://github.com/liaoruoxue/llm_fp) 和 [Free AI API Benchmark](https://github.com/build996/free-ai-api-benchmark) 可索引方法或题目，复用前需要核实对应文件许可。本轮未运行这些候选。
- [Promptfoo 配置](https://www.promptfoo.dev/docs/configuration/reference/) 与 [断言](https://www.promptfoo.dev/docs/configuration/expected-outputs/) 可复用为功能测试执行器。先用明确输出的 fixture，关闭外部评分、重试与并发。成本、延迟和错误断言的实际覆盖按所选适配器验收。

## 预算门槛

先跑零费用的离线检查和假上游。真实探针仅在用户设定请求数、token、费用与并发上限后运行，到达任一上限立即停止。默认真实请求预算为 0。允许少量已授权的能力测试，模型指纹另设预算，在能力验收完成且有具体鉴别问题时才启动。保存数据集版本、参考时间、采样参数、样本量与失败率。身份未知的资源可以进入经测试且获得授权的任务范围。
