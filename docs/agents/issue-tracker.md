# 任务跟踪：本地 Markdown

项目的功能规格与探索记录保存在 `.scratch/`，执行工单保存在 `docs/Tickets/`。

## 文件约定

- 每项功能使用一个目录：`.scratch/<feature-slug>/`。
- 功能规格保存在 `.scratch/<feature-slug>/spec.md`。
- 每个实现工单使用独立文件：`docs/Tickets/<NN>-<slug>.md`。工单从 `01` 开始按依赖顺序编号。
- 所有新工单统一写入 `docs/Tickets/`；本文覆盖通用 `to-tickets` 技能模板中的默认目录。
- 工单使用 `**Blocked by:**` 记录前置工单的编号和标题；可立即开始的工单记录 `None (can start immediately)`。
- 在文件靠近开头的位置使用 `**Status:**` 记录状态。状态名称及映射见 `docs/agents/triage-labels.md`。
- 讨论记录追加在文件末尾的 `## Comments` 标题下。

已发布的规格和可执行的实现工单使用 `ready-for-agent`。工单完成并验证后，状态更新为 `resolved`。前置工单全部完成并标记为 `resolved` 后，依赖它们的工单可以开始。

## 发布与读取

- 发布规格或工单时，按上述路径创建对应文件及所需目录。
- 获取工单时，读取用户提供的路径；用户提供工单编号时，结合功能目录定位对应文件。

## Wayfinding

`/wayfinder` 使用地图文件和子任务组织大型探索。

- 地图文件保存在 `.scratch/<effort>/map.md`，内容包含 Notes、Decisions-so-far 和 Fog。
- 子任务保存在 `docs/Tickets/<NN>-<slug>.md`，从 `01` 开始编号。
- `Type:` 记录任务类型，使用 `research`、`prototype`、`grilling` 或 `task`。
- `Blocked by:` 记录前置任务编号；所有前置任务均为 `resolved` 后，当前任务进入可执行区域。
- `Status:` 使用 `open`、`claimed` 或 `resolved` 记录 Wayfinding 任务进度。
- 开始任务时写入 `Status: claimed` 并保存。
- 完成任务时，在 `## Answer` 下追加答案，写入 `Status: resolved`，再将摘要和链接追加到地图的 Decisions-so-far。
