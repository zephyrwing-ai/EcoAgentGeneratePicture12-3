# 任务跟踪：本地 Markdown

项目文档采用单树结构：产品需求保存在 `docs/prd/`，工程规格保存在 `docs/prd/specs/<module>/spec.md`，执行工单保存在对应 spec 的 `tickets/` 目录。探索记录保存在 `.scratch/`。

## 文件约定

- PRD 保存在 `docs/prd/`，索引为 `docs/prd/README.md`。
- 工程规格保存在 `docs/prd/specs/<module>/spec.md`，索引为 `docs/prd/specs/README.md`。
- 每个实现工单使用独立文件：`docs/prd/specs/<module>/tickets/T-<SPEC>-<local>-<slug>.md`。
- Ticket ID 使用 `T-<SPEC>-<local>`，其中 `<SPEC>` 是父 Spec 编号，`<local>` 是该 Spec 内的顺序。
- `Queue order` 单独记录全局执行顺序；依赖关系使用完整 Ticket ID。
- 所有新工单写入其 `Parent spec` 对应的 `tickets/` 目录；本文覆盖通用 `to-tickets` 技能模板中的默认目录。
- 每个 Spec 在顶部记录 `父 PRD` 和 `所属工单`，在末尾重复完整的追踪链接。
- 每个工单在顶部记录 `Queue order`、`Parent spec`、`Related specs`、`PRD refs` 和 `Spec refs`。
- 工单使用 `**Blocked by:**` 记录前置工单的编号和标题；可立即开始的工单记录 `None (can start immediately)`。
- 在文件靠近开头的位置使用 `**Status:**` 记录状态。状态名称及映射见 `docs/agents/triage-labels.md`。
- 讨论记录追加在文件末尾的 `## Comments` 标题下。

已发布的规格和可执行的实现工单使用 `ready-for-agent`。工单完成并验证后，状态更新为 `resolved`。前置工单全部完成并标记为 `resolved` 后，依赖它们的工单可以开始。

## 发布与读取

- 发布规格或工单时，按上述路径创建对应文件及所需目录，并更新 `docs/prd/specs/README.md` 的映射表。
- 获取工单时，读取用户提供的路径；用户提供工单编号时，从 `docs/prd/specs/README.md` 定位主归属和文件路径。
- `docs/prd/specs/README.md` 是导航和追踪索引；Spec 与 Ticket 顶部的父级字段是事实源。

## Wayfinding

`/wayfinder` 使用地图文件和子任务组织大型探索。

- 地图文件保存在 `.scratch/<effort>/map.md`，内容包含 Notes、Decisions-so-far 和 Fog。
- 探索子任务保存在 `.scratch/<effort>/issues/<NN>-<slug>.md`，从 `01` 开始编号；探索结论确认后，再发布为正式 Spec 和 Ticket。
- `Type:` 记录任务类型，使用 `research`、`prototype`、`grilling` 或 `task`。
- `Blocked by:` 记录前置任务编号；所有前置任务均为 `resolved` 后，当前任务进入可执行区域。
- `Status:` 使用 `open`、`claimed` 或 `resolved` 记录 Wayfinding 任务进度。
- 开始任务时写入 `Status: claimed` 并保存。
- 完成任务时，在 `## Answer` 下追加答案，写入 `Status: resolved`，再将摘要和链接追加到地图的 Decisions-so-far。
