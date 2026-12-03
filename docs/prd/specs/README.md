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
      -> T-<SPEC>-<local> tickets/<slug>.md
```

## 模块

| ID | Spec | 责任 | 工单 |
| --- | --- | --- | --- |
| SPEC-00 | [工程基线与跨模块契约](./00-platform/spec.md) | Docker 运行、模块边界、HTTP、数据所有权、质量与安全、测试基线 | [T-00-01](./00-platform/tickets/T-00-01-local-stack-foundation.md)、[T-00-02](./00-platform/tickets/T-00-02-operations-capacity-real-provider.md) |
| SPEC-01 | [账号、权限与后台](./01-account-admin/spec.md) | 登录、会话、账号、权限、历史查询、统计、审计 | [T-01-01](./01-account-admin/tickets/T-01-01-auth-session-shell.md)、[T-01-02](./01-account-admin/tickets/T-01-02-account-lifecycle.md)、[T-01-03](./01-account-admin/tickets/T-01-03-history-products-lifecycle.md)、[T-01-04](./01-account-admin/tickets/T-01-04-admin-operations.md) |
| SPEC-02 | [商品录入](./02-product-intake/spec.md) | 商品资料、参考图、语音转写、事实确认 | [T-02-01](./02-product-intake/tickets/T-02-01-product-draft-facts.md)、[T-02-02](./02-product-intake/tickets/T-02-02-reference-assets-quality.md)、[T-02-03](./02-product-intake/tickets/T-02-03-voice-transcription-facts.md) |
| SPEC-03 | [生成流水线](./03-generation-pipeline/spec.md) | 提示词、Provider、任务队列、四图合成、重试和价格版本 | [T-03-01](./03-generation-pipeline/tickets/T-03-01-provider-gateway-storage-boundary.md)、[T-03-02](./03-generation-pipeline/tickets/T-03-02-prompt-planning.md)、[T-03-03](./03-generation-pipeline/tickets/T-03-03-generation-options-jobs-queue.md)、[T-03-04](./03-generation-pipeline/tickets/T-03-04-worker-four-slot-execution.md)、[T-03-05](./03-generation-pipeline/tickets/T-03-05-subject-scene-pipeline.md)、[T-03-06](./03-generation-pipeline/tickets/T-03-06-deterministic-compositor-policy.md)、[T-03-07](./03-generation-pipeline/tickets/T-03-07-retry-recovery-partial.md)、[T-03-08](./03-generation-pipeline/tickets/T-03-08-price-versioning.md) |
| SPEC-04 | [Web App](./04-web-app/spec.md) | 路由、创建向导、进度、结果、后台页面、可访问性 | [T-04-01](./04-web-app/tickets/T-04-01-result-workspace-downloads.md)、[T-04-02](./04-web-app/tickets/T-04-02-release-verification.md) |

## 工单归属

每个工单只有一个主归属 Spec。Ticket ID 为 `T-<SPEC>-<local>`，执行顺序单独记录在 `Queue order` 中。

| Ticket | Queue | 主归属 | 关联 Specs | 父 PRD |
| --- | --- | --- | --- | --- |
| [T-00-01](./00-platform/tickets/T-00-01-local-stack-foundation.md) | 01 | [SPEC-00](./00-platform/spec.md) | SPEC-01、SPEC-04 | [PRD-01](../PRD-01-产品定义与范围.md)、[PRD-02](../PRD-02-已确认决策.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-01-01](./01-account-admin/tickets/T-01-01-auth-session-shell.md) | 02 | [SPEC-01](./01-account-admin/spec.md) | SPEC-04 | [PRD-03](../PRD-03-用户角色与权限.md)、[PRD-04](../PRD-04-核心业务流程.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-01-02](./01-account-admin/tickets/T-01-02-account-lifecycle.md) | 03 | [SPEC-01](./01-account-admin/spec.md) | SPEC-04 | [PRD-03](../PRD-03-用户角色与权限.md)、[PRD-04](../PRD-04-核心业务流程.md)、[PRD-09](../PRD-09-历史记录与后台.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-01](./03-generation-pipeline/tickets/T-03-01-provider-gateway-storage-boundary.md) | 04 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-00、SPEC-02 | [PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-02-01](./02-product-intake/tickets/T-02-01-product-draft-facts.md) | 05 | [SPEC-02](./02-product-intake/spec.md) | SPEC-03、SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-02-02](./02-product-intake/tickets/T-02-02-reference-assets-quality.md) | 06 | [SPEC-02](./02-product-intake/spec.md) | SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-02-03](./02-product-intake/tickets/T-02-03-voice-transcription-facts.md) | 07 | [SPEC-02](./02-product-intake/spec.md) | SPEC-03、SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-02](./03-generation-pipeline/tickets/T-03-02-prompt-planning.md) | 08 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02、SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-07](../PRD-07-保温包装图模板.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-03](./03-generation-pipeline/tickets/T-03-03-generation-options-jobs-queue.md) | 09 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-01、SPEC-02、SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-04](./03-generation-pipeline/tickets/T-03-04-worker-four-slot-execution.md) | 10 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-08](../PRD-08-生成任务与异常.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-05](./03-generation-pipeline/tickets/T-03-05-subject-scene-pipeline.md) | 11 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02 | [PRD-07](../PRD-07-保温包装图模板.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-06](./03-generation-pipeline/tickets/T-03-06-deterministic-compositor-policy.md) | 12 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-02、SPEC-04 | [PRD-06](../PRD-06-商品资料语音与提示词.md)、[PRD-07](../PRD-07-保温包装图模板.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-07](./03-generation-pipeline/tickets/T-03-07-retry-recovery-partial.md) | 13 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-08](../PRD-08-生成任务与异常.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-04-01](./04-web-app/tickets/T-04-01-result-workspace-downloads.md) | 14 | [SPEC-04](./04-web-app/spec.md) | SPEC-03 | [PRD-05](../PRD-05-页面与交互规格.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-09](../PRD-09-历史记录与后台.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-03-08](./03-generation-pipeline/tickets/T-03-08-price-versioning.md) | 15 | [SPEC-03](./03-generation-pipeline/spec.md) | SPEC-04 | [PRD-07](../PRD-07-保温包装图模板.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-01-03](./01-account-admin/tickets/T-01-03-history-products-lifecycle.md) | 16 | [SPEC-01](./01-account-admin/spec.md) | SPEC-02、SPEC-03、SPEC-04 | [PRD-04](../PRD-04-核心业务流程.md)、[PRD-09](../PRD-09-历史记录与后台.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-01-04](./01-account-admin/tickets/T-01-04-admin-operations.md) | 17 | [SPEC-01](./01-account-admin/spec.md) | SPEC-03、SPEC-04 | [PRD-03](../PRD-03-用户角色与权限.md)、[PRD-09](../PRD-09-历史记录与后台.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-04-02](./04-web-app/tickets/T-04-02-release-verification.md) | 18 | [SPEC-04](./04-web-app/spec.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03 | [PRD-03](../PRD-03-用户角色与权限.md)、[PRD-04](../PRD-04-核心业务流程.md)、[PRD-05](../PRD-05-页面与交互规格.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-09](../PRD-09-历史记录与后台.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |
| [T-00-02](./00-platform/tickets/T-00-02-operations-capacity-real-provider.md) | 19 | [SPEC-00](./00-platform/spec.md) | SPEC-01、SPEC-03 | [PRD-01](../PRD-01-产品定义与范围.md)、[PRD-08](../PRD-08-生成任务与异常.md)、[PRD-10](../PRD-10-非功能需求.md)、[PRD-11](../PRD-11-验收标准与测试场景.md) |

归属判定说明：

- `T-04-01` 以结果工作台和下载闭环为主，主归 `SPEC-04`；生成版本和下载数据接口保留在 `SPEC-03`。
- `T-01-03` 以历史查询和任务生命周期为主，主归 `SPEC-01`；商品库、复用和软删除分别关联 `SPEC-02`、`SPEC-03`。
- `T-00-02` 以容量、备份恢复、清理和真实 Provider 放行为主，主归 `SPEC-00`；真实 Provider 能力本身仍由 `SPEC-03` 定义。

## PRD 派生关系

| PRD | 主要 Specs | 说明 |
| --- | --- | --- |
| [PRD-01 产品定义与范围](../PRD-01-产品定义与范围.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 产品范围、原则和成功指标 |
| [PRD-02 已确认决策](../PRD-02-已确认决策.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 产品、技术和图像生产链的全局决策 |
| [PRD-03 用户角色与权限](../PRD-03-用户角色与权限.md) | SPEC-01、SPEC-04 | 账号、权限、审计和后台入口 |
| [PRD-04 核心业务流程](../PRD-04-核心业务流程.md) | SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 端到端业务流程和分支流程 |
| [PRD-05 页面与交互规格](../PRD-05-页面与交互规格.md) | SPEC-04 | 页面、状态、响应式和可访问性 |
| [PRD-06 商品资料、语音与提示词](../PRD-06-商品资料语音与提示词.md) | SPEC-02、SPEC-03、SPEC-04 | 商品事实、语音、提示词和向导交互 |
| [PRD-07 保温包装图模板](../PRD-07-保温包装图模板.md) | SPEC-03、SPEC-04 | 槽位、场景、文字、价格呈现和结果预览 |
| [PRD-08 生成任务与异常](../PRD-08-生成任务与异常.md) | SPEC-03、SPEC-04 | 任务状态、快照、排队、重试和结果 |
| [PRD-09 历史记录与后台](../PRD-09-历史记录与后台.md) | SPEC-01、SPEC-03、SPEC-04 | 历史、后台、复用、软删除和审计 |
| [PRD-10 非功能需求](../PRD-10-非功能需求.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 安全、性能、可靠性、容量和运维 |
| [PRD-11 验收标准与测试场景](../PRD-11-验收标准与测试场景.md) | SPEC-00、SPEC-01、SPEC-02、SPEC-03、SPEC-04 | 业务验收、自动化和真实验收 |
| [产品研究与电商素材规范](../../research/01-产品研究与电商素材规范.md) | SPEC-02、SPEC-03、SPEC-04 | 研究证据、平台规则和素材判断 |

## 使用规则

- `README.md` 是导航和追踪索引，Specs 与 Tickets 顶部的父级字段是事实源。
- 新增 Spec 时，在 `docs/prd/specs/<module>/spec.md` 声明父 PRD，并建立 `tickets/`。
- 新增 Ticket 时，使用 `T-<SPEC>-<local>` 作为身份编号，并在顶部声明 `Queue order`、`Parent spec`、`Related specs` 和 `PRD refs`。
- `Queue order` 保持全局执行顺序；`T-<SPEC>-<local>` 表示结构归属，两者分别维护。
