# 任务跟踪：本地 Markdown

项目的规格和任务以 Markdown 文件保存在 `.scratch/`。

## 文件约定

- 每项功能使用一个目录：`.scratch/<feature-slug>/`。
- 功能规格保存在 `.scratch/<feature-slug>/spec.md`。
- 每个实现任务使用独立文件：`.scratch/<feature-slug>/tickets/<NN>-<slug>.md`。任务从 `01` 开始按依赖顺序编号。
- 任务使用 `**Blocked by:**` 记录前置任务的编号和标题；可立即开始的任务记录 `None (can start immediately)`。
- 在文件靠近开头的位置使用 `**Status:**` 记录状态。状态名称及映射见 `docs/agents/triage-labels.md`。
- 讨论记录追加在文件末尾的 `## Comments` 标题下。

已发布的规格和可执行的实现任务使用 `ready-for-agent`。任务完成并验证后，状态更新为 `resolved`。前置任务全部完成并标记为 `resolved` 后，依赖它们的任务可以开始。

## 发布与读取

- 发布规格或任务时，按上述路径创建对应文件及所需目录。
- 获取任务时，读取用户提供的路径；用户提供任务编号时，结合功能目录定位对应文件。

## Wayfinding

`/wayfinder` 使用地图文件和子任务组织大型探索。

- 地图文件保存在 `.scratch/<effort>/map.md`，内容包含 Notes、Decisions-so-far 和 Fog。
- 子任务保存在 `.scratch/<effort>/tickets/<NN>-<slug>.md`，从 `01` 开始编号。
- `Type:` 记录任务类型，使用 `research`、`prototype`、`grilling` 或 `task`。
- `Blocked by:` 记录前置任务编号；所有前置任务均为 `resolved` 后，当前任务进入可执行区域。
- `Status:` 使用 `open`、`claimed` 或 `resolved` 记录 Wayfinding 任务进度。
- 开始任务时写入 `Status: claimed` 并保存。
- 完成任务时，在 `## Answer` 下追加答案，写入 `Status: resolved`，再将摘要和链接追加到地图的 Decisions-so-far。
