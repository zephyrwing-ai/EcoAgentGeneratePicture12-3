# 工程规格索引

状态：ready-for-agent  
更新时间：2026-12-03  
事实来源：`docs/prd/`、`docs/research/`、`GLOSSARY.md`、`docs/adr/`

本目录是从 PRD 派生出的工程规格树。每个模块目录保存一个 `spec.md`，模块目录下的 `tickets/` 保存该规格拆分出的执行工单。

## 层级

```text
PRD 文档
  -> SPEC-00 工程基线与跨模块契约
  -> SPEC-01 账号、权限与后台
  -> SPEC-02 商品录入
  -> SPEC-03 生成流水线
  -> SPEC-04 Web App
      -> tickets/<NN>-<slug>.md
```

## 模块

| ID | Spec | 责任 | 工单 |
| --- | --- | --- | --- |
| SPEC-00 | [工程基线与跨模块契约](./00-platform/spec.md) | Docker 运行、模块边界、HTTP、数据所有权、质量与安全、测试基线 | [T-01](./00-platform/tickets/01-local-stack-foundation.md)、[T-19](./00-platform/tickets/19-operations-capacity-real-provider.md) |
| SPEC-01 | [账号、权限与后台](./01-account-admin/spec.md) | 登录、会话、账号、权限、历史查询、统计、审计 | [T-02](./01-account-admin/tickets/02-auth-session-shell.md)、[T-03](./01-account-admin/tickets/03-account-lifecycle.md)、[T-16](./01-account-admin/tickets/16-history-products-lifecycle.md)、[T-17](./01-account-admin/tickets/17-admin-operations.md) |
| SPEC-02 | [商品录入](./02-product-intake/spec.md) | 商品资料、参考图、语音转写、事实确认 | [T-05](./02-product-intake/tickets/05-product-draft-facts.md)、[T-06](./02-product-intake/tickets/06-reference-assets-quality.md)、[T-07](./02-product-intake/tickets/07-voice-transcription-facts.md) |
| SPEC-03 | [生成流水线](./03-generation-pipeline/spec.md) | 提示词、Provider、任务队列、四图合成、重试和价格版本 | [T-04](./03-generation-pipeline/tickets/04-provider-gateway-storage-boundary.md)、[T-08](./03-generation-pipeline/tickets/08-prompt-planning.md)、[T-09](./03-generation-pipeline/tickets/09-generation-options-jobs-queue.md)、[T-10](./03-generation-pipeline/tickets/10-worker-four-slot-execution.md)、[T-11](./03-generation-pipeline/tickets/11-subject-scene-pipeline.md)、[T-12](./03-generation-pipeline/tickets/12-deterministic-compositor-policy.md)、[T-13](./03-generation-pipeline/tickets/13-retry-recovery-partial.md)、[T-15](./03-generation-pipeline/tickets/15-price-versioning.md) |
| SPEC-04 | [Web App](./04-web-app/spec.md) | 路由、创建向导、进度、结果、后台页面、可访问性 | [T-14](./04-web-app/tickets/14-result-workspace-downloads.md)、[T-18](./04-web-app/tickets/18-release-verification.md) |

## 工单归属

每个工单只有一个主归属 Spec。跨模块依赖保存在工单的 `Related specs` 中，不复制工单文件。

| Ticket | 主归属 | 关联 Specs | 父 PRD |
| --- | --- | --- | --- |
| [T-01](./00-platform/tickets/01-local-stack-foundation.md) | [SPEC-00](./00-platform/spec.md) | SPEC-01、SPEC-04 | [PRD-02](../02-已确认决策.md)、[PRD-03](../03-产品定义与范围.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-02](./01-account-admin/tickets/02-auth-session-shell.md) | [SPEC-01](./01-account-admin/spec.md) | SPEC-04 | [PRD-04](../04-用户角色与权限.md)、[PRD-05](../05-核心业务流程.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-03](./01-account-admin/tickets/03-account-lifecycle.md) | [SPEC-01](./01-account-admin/spec.md) | SPEC-04 | [PRD-04](../04-用户角色与权限.md)、[PRD-05](../05-核心业务流程.md)、[PRD-10](../10-历史记录与后台.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-04](./03-generation-pipeline/tickets/04-provider-gateway-storage-boundary.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-00、SPEC-02 | [PRD-07](../07-商品资料语音与提示词.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-05](./02-product-intake/tickets/05-product-draft-facts.md) | [SPEC-02](./02-product-intake/spec.md) | SPEC-03、SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-07](../07-商品资料语音与提示词.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-06](./02-product-intake/tickets/06-reference-assets-quality.md) | [SPEC-02](./02-product-intake/spec.md) | SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-07](../07-商品资料语音与提示词.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-07](./02-product-intake/tickets/07-voice-transcription-facts.md) | [SPEC-02](./02-product-intake/spec.md) | SPEC-03、SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-07](../07-商品资料语音与提示词.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-08](./03-generation-pipeline/tickets/08-prompt-planning.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02、SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-07](../07-商品资料语音与提示词.md)、[PRD-08](../08-保温包装图模板.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-09](./03-generation-pipeline/tickets/09-generation-options-jobs-queue.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-01、SPEC-02、SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-10](./03-generation-pipeline/tickets/10-worker-four-slot-execution.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-09](../09-生成任务与异常.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-11](./03-generation-pipeline/tickets/11-subject-scene-pipeline.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02 | [PRD-08](../08-保温包装图模板.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-12](./03-generation-pipeline/tickets/12-deterministic-compositor-policy.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02、SPEC-04 | [PRD-07](../07-商品资料语音与提示词.md)、[PRD-08](../08-保温包装图模板.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-13](./03-generation-pipeline/tickets/13-retry-recovery-partial.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-09](../09-生成任务与异常.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-14](./04-web-app/tickets/14-result-workspace-downloads.md) | [SPEC-04](./04-web-app/spec.md) | SPEC-03 | [PRD-06](../06-页面与交互规格.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-10](../10-历史记录与后台.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-15](./03-generation-pipeline/tickets/15-price-versioning.md) | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-08](../08-保温包装图模板.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-16](./01-account-admin/tickets/16-history-products-lifecycle.md) | [SPEC-01](./01-account-admin/spec.md) | SPEC-02、SPEC-03、SPEC-04 | [PRD-05](../05-核心业务流程.md)、[PRD-10](../10-历史记录与后台.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-17](./01-account-admin/tickets/17-admin-operations.md) | [SPEC-01](./01-account-admin/spec.md) | SPEC-03、SPEC-04 | [PRD-04](../04-用户角色与权限.md)、[PRD-10](../10-历史记录与后台.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-18](./04-web-app/tickets/18-release-verification.md) | [SPEC-04](./04-web-app/spec.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03 | [PRD-04](../04-用户角色与权限.md)、[PRD-05](../05-核心业务流程.md)、[PRD-06](../06-页面与交互规格.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-10](../10-历史记录与后台.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |
| [T-19](./00-platform/tickets/19-operations-capacity-real-provider.md) | [SPEC-00](./00-platform/spec.md) | SPEC-01、SPEC-03 | [PRD-03](../03-产品定义与范围.md)、[PRD-09](../09-生成任务与异常.md)、[PRD-11](../11-非功能需求.md)、[PRD-12](../12-验收标准与测试场景.md) |

归属判定说明：

- `T-14` 以结果工作台和下载闭环为主，主归 `SPEC-04`；生成版本和下载数据接口保留在 `SPEC-03`。
- `T-16` 以历史查询和任务生命周期为主，主归 `SPEC-01`；商品库、复用和软删除分别关联 `SPEC-02`、`SPEC-03`。
- `T-19` 以容量、备份恢复、清理和真实 Provider 放行为主，主归 `SPEC-00`；真实 Provider 能力本身仍由 `SPEC-03` 定义。

## PRD 派生关系

| PRD | 主要 Specs | 说明 |
| --- | --- | --- |
| [PRD-02 已确认决策](../02-已确认决策.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 产品、技术和图像生产链的全局决策 |
| [PRD-03 产品定义与范围](../03-产品定义与范围.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 产品范围、原则和成功指标 |
| [PRD-04 用户角色与权限](../04-用户角色与权限.md) | SPEC-01、SPEC-04 | 账号、权限、审计和后台入口 |
| [PRD-05 核心业务流程](../05-核心业务流程.md) | SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 端到端业务流程和分支流程 |
| [PRD-06 页面与交互规格](../06-页面与交互规格.md) | SPEC-04 | 页面、状态、响应式和可访问性 |
| [PRD-07 商品资料、语音与提示词](../07-商品资料语音与提示词.md) | SPEC-02、SPEC-03、SPEC-04 | 商品事实、语音、提示词和向导交互 |
| [PRD-08 保温包装图模板](../08-保温包装图模板.md) | SPEC-03、SPEC-04 | 槽位、场景、文字、价格呈现和结果预览 |
| [PRD-09 生成任务与异常](../09-生成任务与异常.md) | SPEC-03、SPEC-04 | 任务状态、快照、排队、重试和结果 |
| [PRD-10 历史记录与后台](../10-历史记录与后台.md) | SPEC-01、SPEC-03、SPEC-04 | 历史、后台、复用、软删除和审计 |
| [PRD-11 非功能需求](../11-非功能需求.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 安全、性能、可靠性、容量和运维 |
| [PRD-12 验收标准与测试场景](../12-验收标准与测试场景.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 业务验收、自动化和真实验收 |
| [产品研究与电商素材规范](../../research/01-产品研究与电商素材规范.md) | SPEC-02、SPEC-03、SPEC-04 | 研究证据、平台规则和素材判断 |

## 使用规则

- `README.md` 是导航和追踪索引，Specs 与 Tickets 顶部的父级字段是事实源。
- 新增 Spec 时，在 `docs/prd/specs/<module>/spec.md` 声明父 PRD，并建立 `tickets/`。
- 新增 Ticket 时，保留全局唯一编号，并在顶部声明 `Parent spec`、`Related specs` 和 `PRD refs`。
- 跨模块变更只更新相关的 Spec 和 Ticket，不复制模块文档。
