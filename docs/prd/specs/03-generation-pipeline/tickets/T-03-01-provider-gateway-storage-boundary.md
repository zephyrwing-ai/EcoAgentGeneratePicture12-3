# T-03-01: Provider Gateway 与私有对象边界

**What to build:** API 与 Worker 通过统一能力接口调用提示词与事实抽取、语音转写、商品抠图和场景生图能力。系统按 `mock` 或真实火山模式装配适配器，服务端从私有 MinIO 读取输入并暂存给 Provider，Provider 返回后立即校验、写入 MinIO、回读确认，同时记录可观测但不含密钥的调用元数据。

**Queue order:** 04

**Parent spec:** [SPEC-03 生成流水线](../spec.md)

**Related specs:** [SPEC-00 工程基线与跨模块契约](../../00-platform/spec.md)、[SPEC-02 商品录入](../../02-product-intake/spec.md)

**PRD refs:** [PRD-06](../../../PRD-06-商品资料语音与提示词.md)、[PRD-08](../../../PRD-08-生成任务与异常.md)、[PRD-10](../../../PRD-10-非功能需求.md)、[PRD-11](../../../PRD-11-验收标准与测试场景.md)

**Blocked by:** T-00-01: 可运行的本地全栈行走骨架

**Spec refs:** [SPEC-03](../spec.md) §6；[SPEC-00](../../00-platform/spec.md) §2.2、§2.3、§2.6、§5.4；AC-PIPELINE-16。

**Status:** ready-for-agent

- [ ] 四类能力具备统一请求、响应、错误和取消契约；业务代码只依赖能力接口，不依赖火山 SDK 类型。
- [ ] `mock` 模式覆盖成功、部分成功、超时、限流、内容拒绝和无效输出；真实模式缺少必需凭证时启动失败。
- [ ] 服务级 Key 优先于统一 Key，密钥只存在于 API 与 Worker 环境；浏览器、日志、调用记录和任务快照均不出现密钥、签名 URL、原始音频或完整 Provider 输入。
- [ ] MinIO 保持私有；Provider 输入使用服务端上传、Base64、multipart 或短期 TOS 暂存中的一种受控方式发送。
- [ ] Provider 返回结果在进入完成状态前完成 MIME 与大小校验、SHA-256 计算、MinIO 写入和回读确认。
- [ ] Provider 返回的临时结果链接在 24 小时有效期内完成下载与转存，任务状态以 MinIO 写入成功为前提。
- [ ] 错误归一化为可重试与永久失败两类，并记录 Provider、模型、状态、延迟、用量与脱敏摘要。
- [ ] Mock 与真实适配器运行同一套契约测试；真实计费 smoke 通过显式命令执行。
