# 项目文档

项目采用“PRD → 工程规格 → 执行工单”的单树结构。每一层只保存自己的事实，父级通过路径和显式引用向下派生。

## 派生关系

```text
docs/prd/                       产品需求
  -> docs/prd/specs/<module>/   工程规格
      -> tickets/               执行工单
```

## 目录

```text
docs/
├── README.md
├── prd/
│   ├── README.md
│   ├── PRD-01-产品定义与范围.md
│   ├── PRD-02-已确认决策.md
│   ├── PRD-03-用户角色与权限.md
│   ├── PRD-04-核心业务流程.md
│   ├── PRD-05-页面与交互规格.md
│   ├── PRD-06-商品资料语音与提示词.md
│   ├── PRD-07-保温包装图模板.md
│   ├── PRD-08-生成任务与异常.md
│   ├── PRD-09-历史记录与后台.md
│   ├── PRD-10-非功能需求.md
│   ├── PRD-11-验收标准与测试场景.md
│   └── specs/
│       ├── README.md
│       ├── 00-platform/
│       │   ├── spec.md
│       │   └── tickets/
│       ├── 01-account-admin/
│       │   ├── spec.md
│       │   └── tickets/
│       ├── 02-product-intake/
│       │   ├── spec.md
│       │   └── tickets/
│       ├── 03-generation-pipeline/
│       │   ├── spec.md
│       │   └── tickets/
│       └── 04-web-app/
│           ├── spec.md
│           └── tickets/
├── research/
│   └── 01-产品研究与电商素材规范.md
├── bugs/
│   ├── README.md
│   └── BUG-*.md
├── adr/
├── raw/
└── agents/
```

## 文档职责

| 层 | 位置 | 负责 | 保持独立的内容 |
| --- | --- | --- | --- |
| PRD | `docs/prd/` | 产品定义、用户行为、范围、业务规则和业务验收 | 用户目标、页面行为、产品边界 |
| Specs | `docs/prd/specs/<module>/spec.md` | 模块边界、API、数据、状态、工程验收和测试契约 | 可编码的系统契约 |
| Tickets | `docs/prd/specs/<module>/tickets/` | 可独立执行和验收的纵向切片 | 实现范围、依赖和验收清单 |
| Research | `docs/research/` | 支撑产品判断的研究、平台规则和证据 | 研究结论与来源 |
| Bugs | `docs/bugs/` | 已发现和已修复缺陷的位置、复现、根因与验证 | 缺陷事实与回归依据 |
| ADR | `docs/adr/` | 架构决策及其后果 | 决策记录 |
| Raw | `docs/raw/` | 原始录音、官方资料和历史输入 | 未加工的原始证据 |
| Agents | `docs/agents/` | 任务管理、领域文档和 Agent 执行约定 | 工作流规则 |

`.scratch/` 保存探索、评审和历史讨论，不保存正式规格。正式规格统一放在 `docs/prd/specs/`，避免出现第二个规格入口。

## 派生规则

- PRD 文档使用 `PRD-01` 至 `PRD-11` 标识，`docs/prd/README.md` 维护 PRD 到 Spec 的映射。
- 工程规格使用 `SPEC-00` 至 `SPEC-04` 标识，每个 Spec 只有一个目录。
- 每个 Spec 在顶部声明父 PRD，在末尾列出所属工单。
- 每个 Ticket 在顶部声明 `Queue order`、`Parent spec`、`Related specs`、`PRD refs` 和 `Spec refs`；`Parent spec` 是唯一主归属。
- Ticket 使用 `T-<SPEC>-<local>` 作为身份编号，例如 `T-03-01`；`Queue order` 单独记录全局执行顺序。
- 业务验收保留在 PRD，模块验收保留在 Spec，Ticket 引用两者中适用的验收编号。

## 阅读入口

- 产品评审从 [PRD 索引](./prd/README.md) 开始。
- 工程实现从 [Specs 索引](./prd/specs/README.md) 开始。
- 执行队列从 [Specs 索引](./prd/specs/README.md) 的工单映射开始。
- 产品研究、平台规则和历史证据从 [研究文档](./research/01-产品研究与电商素材规范.md) 开始。
- 缺陷复现、根因与修复验证从 [Bug 记录](./bugs/README.md) 开始。
