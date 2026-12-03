# Herdr Agent 协作规范

版本：`2.0`  
日期：`2026-12-03`  
主读者：Supervisor / 总管理 Agent  
执行读者：`@dev`、`@test`、`@bug`、`@commit`  
文档范围：运行时的 Agent 协作、状态迁移、交接、提交与无人值守

---

## 0. Supervisor 自启动协议

主 Agent 收到本文与 `docs/prd/specs/` 后，按本节启动，不需要等待额外说明。

用户入口指令：

```text
Read docs/agents/HERDR_TICKET_LOOP_OPERATIONS_SPEC.md.
Execute the Supervisor Self-Start protocol for docs/prd/specs/**/tickets/*.md.
Create the required Herdr panes and agents, load their role contracts, then run the ticket queue.
Continue until the queue is empty, a stop file exists, or a ticket is escalated.
```

### 0.1 启动前置检查

```bash
test "${HERDR_ENV:-}" = 1
command -v herdr
test -d docs/prd/specs
test -f docs/prd/specs/README.md
```

任一检查失败时，主 Agent 返回：

```text
BOOTSTRAP_BLOCKED: <failed_check>
```

并在同一回复中给出所需环境、缺失路径和最小修复动作。

### 0.2 启动顺序

1. 读取全部 `docs/prd/specs/**/tickets/*.md`，按全局编号顺序排序。
2. 校验每个 Ticket 的 `spec_ref`、`write_scope`、acceptance 和验证命令；存在独立设计文档时再校验 `design_ref`。
3. 创建 `.herdr/agents/`、`.herdr/runs/`、`.herdr/reports/`。
4. 生成四个角色文件，内容来自第 5 节与第 6、7 节：
   - `.herdr/agents/dev.role.md`
   - `.herdr/agents/test.role.md`
   - `.herdr/agents/bug.role.md`
   - `.herdr/agents/commit.role.md`
5. 确认 Supervisor 所在 Pane 可用。
6. 创建四个执行 Pane。
7. 启动 `dev`、`test`、`bug`、`commit` 四个 Agent。
8. 向四个 Agent 发送角色文件路径，等待 `ROLE_READY`。
9. 初始化 `.herdr/runs/<ticket_id>/state.json`。
10. 开始 Supervisor Loop。

### 0.3 启动完成判据

```text
herdr agent list 显示四个执行 Agent
四个 Agent 均返回 ROLE_READY
首个 Ticket 的 state.json 已创建
Supervisor 已写入 history.jsonl
```

启动完成后再处理第一张 Ticket。

---

## 1. 文档边界

这份文档只描述 Agent 之间如何协作。

上游输入已经由 PRD 和 Spec 流程准备完成：

```text
PRD
  → Agent 生成 docs/prd/specs/<module>/spec.md
  → Human 确认 Spec
  → Agent 生成 docs/prd/specs/<module>/tickets/
  → Herdr Agent Loop
```

`docs/prd/specs/` 是从 PRD 派生出的规格树。每个业务模块在自己的目录内保存 `spec.md` 和 `tickets/`；设计决策保存在 Spec 或 `docs/adr/`。

```text
docs/prd/specs/
├── README.md
├── 00-platform/
│   ├── spec.md
│   └── tickets/
├── 01-account-admin/
│   ├── spec.md
│   └── tickets/
├── 02-product-intake/
├── 03-generation-pipeline/
└── 04-web-app/
```

这份文档从 Ticket 进入 `QUEUED` 开始。PRD、Spec 和 ADR 的内部结构与生成流程由上游文档负责。

Human 对 Spec 的确认属于入口条件。进入队列的 Ticket 表示对应模块已经确认，可以执行。

运行时发现 Spec 或设计决策缺口时，Ticket 进入 `TICKET_BLOCKED`，由 Supervisor 将问题退回上游 Spec 负责人；更新并重新确认后，再重新进入队列。

---

## 2. 协作拓扑

```text
Ticket Queue
    ↓
Supervisor
    ├── prompt / wait / read ──> @dev
    │                               ↓
    │                           READY_FOR_TEST
    │                               ↓
    ├───────────────────────────> @test
    │                               │
    │                       PASS ───┼── BUG_REPORT
    │                        ↓      │       ↓
    │                     @commit   │     @bug
    │                        ↓      │       ↓
    │                      CLOSED    └── READY_FOR_TEST
    │
    └── TICKET_BLOCKED / ESCALATED ──> Human / Spec Owner
```

| 组件 | 职责 |
|---|---|
| Supervisor | 队列、租约、路由、状态、重试、报告 |
| Herdr | Pane、Agent 生命周期、输入发送、状态等待、输出读取 |
| `@dev` | 在 Ticket 范围内实现前后端代码 |
| `@test` | 独立验证 Ticket，输出 PASS 或 BUG_REPORT |
| `@bug` | 判断缺陷、定位根因、修复并回归 |
| `@commit` | 在 Ticket 通过测试后生成唯一标准 commit |

执行环使用一个 Supervisor 和四个执行 Agent。Supervisor 可以是当前 Codex 会话、独立 Pane 或确定性控制器。

---

## 3. 输入契约

### 3.1 Ticket

Ticket 是执行切片，通过 `spec_ref` 指向主 Spec；需要记录独立设计依据时使用 `design_ref` 指向 ADR 或设计章节。

```yaml
schema: ticket.v1
id: T-03-01
module: 03-generation-pipeline
title: support coupon stacking
priority: P1
queue_order: 04

spec_ref: docs/prd/specs/03-generation-pipeline/spec.md@3
design_ref: docs/adr/0001-hybrid-product-image-generation.md@1
acceptance_refs:
  - AC-01
  - AC-02

branch: feat/T-03-01
worktree: ../worktrees/repo/ticket-T-03-01

write_scope:
  - apps/web/src/checkout/**
  - apps/api/src/checkout/**
  - tests/checkout/**

verification:
  - pnpm test checkout
  - pnpm test:e2e checkout

push_mode: branch
```

Ticket 进入 `docs/prd/specs/<module>/tickets/` 前完成以下确认：

- `spec_ref` 指向已确认的模块 Spec。
- `design_ref` 存在时指向已确认的 ADR 或设计章节。
- acceptance 可以从 Spec 定位。
- write_scope 与模块目录一致。
- 验证命令可执行。
- Human 已完成 Spec 确认。

### 3.2 Ticket 与 Spec 的关系

| 内容 | 所在位置 |
|---|---|
| 需求和验收来源 | `docs/prd/specs/<module>/spec.md` |
| 设计依据 | `docs/prd/specs/<module>/spec.md` 或 `docs/adr/` |
| 执行范围和分支 | `docs/prd/specs/<module>/tickets/<NN>-<slug>.md` |

Ticket 通过引用获得上下文，Agent 在执行时读取完整 Spec 与相关 ADR。

---

## 4. 运行状态

### 4.1 主状态

| 状态 | 所有者 | 进入条件 | 出口 |
|---|---|---|---|
| `QUEUED` | Supervisor | Ticket 已确认并入库 | `ASSIGNED` |
| `ASSIGNED` | Supervisor | 已获得写入租约 | `DEV_RUNNING` |
| `DEV_RUNNING` | `@dev` | 开发 Agent 已接收 Ticket | `READY_FOR_TEST`、`ESCALATED` |
| `READY_FOR_TEST` | Supervisor | 开发 handoff 校验通过 | `TEST_RUNNING` |
| `TEST_RUNNING` | `@test` | 测试 Agent 已接收测试快照 | `PASS`、`BUG_REPORT`、`ESCALATED` |
| `PASS` | Supervisor | 全部验收通过 | `COMMITTING` |
| `BUG_REPORT` | `@test` | 存在可复现缺陷 | `BUG_TRIAGE` |
| `BUG_TRIAGE` | `@bug` | 修复 Agent 已接收缺陷 | `FIXING`、`TICKET_BLOCKED`、`ESCALATED` |
| `FIXING` | `@bug` | 根因已定位 | `READY_FOR_TEST` |
| `COMMITTING` | `@commit` | 快照与测试证据一致 | `CLOSED`、`COMMIT_BLOCKED` |
| `CLOSED` | Supervisor | 标准 commit 已完成 | 下一张 Ticket |
| `COMMIT_BLOCKED` | Supervisor | 提交门禁退回 | `DEV_RUNNING`、`ESCALATED` |
| `TICKET_BLOCKED` | Supervisor | Spec、Design 或环境信息不足 | `QUEUED`（更新后）、`ESCALATED` |
| `ESCALATED` | Supervisor | 自动路径需要人工决策 | Human |

### 4.2 主链路

```text
QUEUED
  → ASSIGNED
  → DEV_RUNNING
  → READY_FOR_TEST
  → TEST_RUNNING
      → PASS
          → COMMITTING
              → CLOSED
              → COMMIT_BLOCKED
                  → DEV_RUNNING
      → BUG_REPORT
          → BUG_TRIAGE
              → FIXING
                  → READY_FOR_TEST
              → TICKET_BLOCKED
                  → QUEUED
                  → ESCALATED
```

### 4.3 状态约束

1. `QUEUED` 只接受 `spec_ref`、`design_ref` 和入口确认完整的 Ticket。
2. `READY_FOR_TEST` 只接受 `snapshot_tree`、changed files 和证据完整的开发 handoff。
3. `TEST_RUNNING` 只接受与开发 handoff 相同的 `snapshot_tree`。
4. `PASS` 只接受全部 acceptance 通过并有可定位证据的测试结果。
5. `COMMITTING` 只接受测试快照与当前工作树一致的结果。
6. `TICKET_BLOCKED` 用于 Spec 缺口、Design 缺口和环境阻塞。

### 4.4 重试上限

| 计数器 | 默认上限 | 达到上限 |
|---|---:|---|
| 开发轮次 | 2 | `ESCALATED` |
| 测试轮次 | 3 | `ESCALATED` |
| Bug 修复轮次 | 3 | `ESCALATED` |
| Commit 尝试 | 2 | `ESCALATED` |
| 单 Agent 超时 | 30 分钟 | 一次恢复，随后 `ESCALATED` |

---

## 5. Agent 职责

### 5.1 Supervisor

Supervisor 负责：

- 顺序读取 Ticket Queue。
- 为活动 Ticket 建立 lease。
- 按状态表调用执行 Agent。
- 发送短任务提示。
- 等待 Agent 进入稳定状态。
- 读取 handoff 文件。
- 校验 schema、Ticket 引用、快照和状态迁移。
- 写入 `state.json` 与 `history.jsonl`。
- 管理超时、重试、阻塞和升级。
- 在 `CLOSED` 后推进下一张 Ticket。
- 在批次结束生成报告。

Supervisor 拥有状态写入权与路由权。源码编辑由 `@dev` 和 `@bug` 执行，Git 历史由 `@commit` 执行。

### 5.2 `@dev`

输入：`ASSIGNED`

工作内容：

- 读取 Ticket、Spec、Design 和当前工作树。
- 在 `write_scope` 内实现前后端代码。
- 补充 Ticket 行为对应的测试。
- 运行 Ticket 指定的快速验证。
- 计算 `snapshot_tree`。
- 写 `handoff.dev.json`。

输出：

- `state`: `READY_FOR_TEST`
- `ticket_id`
- `spec_ref`
- `branch`
- `base_sha`
- `snapshot_tree`
- `changed_files`
- `evidence`
- `known_risks`
- `next`: `@test`

权限：

- Ticket 范围内源码读写。
- 测试运行。
- Evidence 与 handoff 写入。
- Git stage、commit、push 由 `@commit` 独占。

### 5.3 `@test`

输入：`READY_FOR_TEST`

工作内容：

- 校验 Ticket、Spec、branch 和 `snapshot_tree`。
- 运行单测、接口测试、E2E 与回归。
- 对照 Spec 验证 acceptance。
- 对界面模块执行状态、响应式与交互检查。
- 保存日志、截图、录屏和复现步骤。
- 输出 PASS 或 BUG_REPORT。

输出：

- `state`: `PASS` 或 `BUG_REPORT`
- `ticket_id`
- `snapshot_tree`
- `acceptance_results`
- `evidence`
- `reproduction`
- `next`: `@commit` 或 `@bug`

权限：

- 源码只读。
- 测试运行。
- `evidence/` 与 `handoff.test.json` 写入。

### 5.4 `@bug`

输入：`BUG_REPORT`

判断分类：

| 分类 | 动作 |
|---|---|
| `VALID_BUG` | 进入 `FIXING` |
| `SPEC_GAP` | 进入 `TICKET_BLOCKED`，回到 Spec 负责人 |
| `DESIGN_GAP` | 进入 `TICKET_BLOCKED`，回到 Design 模块负责人 |
| `ENV_ERROR` | 进入 `TICKET_BLOCKED`，等待环境恢复 |
| `FLAKY` | 进入 `TICKET_BLOCKED`，记录不稳定证据 |
| `UNKNOWN` | 进入 `ESCALATED` |

修复内容：

- 定位根因。
- 在 write_scope 内修改源码。
- 补充回归测试。
- 运行异常用例和受影响范围。
- 重新计算 `snapshot_tree`。
- 写 `handoff.bug.json`。

输出：

- `state`: `FIX_READY`
- `ticket_id`
- `bug_category`
- `root_cause`
- `changed_files`
- `regression_evidence`
- `snapshot_tree`
- `next`: `@test`

权限：

- Ticket 范围内源码读写。
- 测试运行。
- Evidence 与 handoff 写入。
- Git stage、commit、push 由 `@commit` 独占。

### 5.5 `@commit`

输入：`PASS`

提交时机：

```text
TEST_RUNNING → PASS
Supervisor 校验 PASS handoff
Supervisor 进入 COMMITTING
@commit 校验当前 snapshot_tree 与测试快照一致
@commit 为当前 Ticket 创建一个最终 commit
```

一个 Ticket 对应一个 commit。开发、修复和测试中的内容保持为工作树变更。

提交前检查：

1. Ticket 状态为 `COMMITTING`。
2. `ticket_id`、`spec_ref` 和 branch 一致。
3. 当前 `snapshot_tree` 等于测试快照。
4. changed files 位于 write_scope。
5. acceptance 全部有 PASS 证据。
6. commit message 符合模板。
7. `git diff --check` 通过。
8. pre-commit hooks 通过。
9. secret、超大文件与构建产物检查通过。
10. 当前分支尚无同一 Ticket 的最终 commit。

成功输出：

- `state`: `CLOSED`
- `ticket_id`
- `commit_sha`
- `commit_subject`
- `files_committed`
- `tree_sha`
- `pushed`

失败输出：

- `state`: `COMMIT_BLOCKED`
- `reason`
- `evidence`
- `next`: `@dev` 或 `@bug`

权限：

- 源码只读。
- Git stage、commit、push、tag 独占。
- Commit 内容限定为测试通过的 Ticket 快照。

---

## 6. Handoff 协议

### 6.1 文件位置

```text
.herdr/runs/<ticket_id>/
├── state.json
├── history.jsonl
├── work.dev.json
├── handoff.dev.json
├── work.test.json
├── handoff.test.json
├── work.bug.json
├── handoff.bug.json
├── work.commit.json
├── handoff.commit.json
├── commit-msg.txt
└── evidence/
```

Terminal 文本用于观察，handoff 文件是状态机的输入。

### 6.2 Envelope

```json
{
  "schema": "handoff.v1",
  "ticket_id": "T-03-01",
  "state": "READY_FOR_TEST",
  "agent": "@dev",
  "attempt": 1,
  "spec_ref": "docs/prd/specs/03-generation-pipeline/spec.md@3",
  "branch": "feat/T-03-01",
  "base_sha": "38b4f3a",
  "snapshot_tree": "e2b46f8c7d...",
  "changed_files": [
    "apps/web/src/checkout/CouponStack.tsx",
    "apps/api/src/checkout/coupon.ts",
    "tests/checkout/coupon-stacking.test.ts"
  ],
  "evidence": [
    "evidence/self-check.json"
  ],
  "decision": null,
  "blocked_reason": null,
  "next": "@test",
  "created_at": "2026-12-03T11:20:00+08:00"
}
```

### 6.3 校验

Supervisor 校验：

1. schema 为 `handoff.v1`。
2. `ticket_id` 与当前 Ticket 一致。
3. `state` 在合法枚举中。
4. `spec_ref` 与 Ticket 一致。
5. `branch` 与 Ticket 一致。
6. `snapshot_tree` 为有效 Git tree SHA。
7. `changed_files` 位于允许范围。
8. `next` 与状态表一致。
9. 证据路径存在。
10. `created_at` 晚于上一状态时间。

### 6.4 Snapshot

`snapshot_tree` 代表当前工作树的完整 Git tree：

```bash
snapshot_tree=$(
  tmp_index=$(mktemp)
  GIT_INDEX_FILE="$tmp_index" git read-tree HEAD
  GIT_INDEX_FILE="$tmp_index" git add -A
  GIT_INDEX_FILE="$tmp_index" git write-tree
  rm -f "$tmp_index"
)
```

同一个 `snapshot_tree` 贯穿开发、测试、修复和 commit 门禁。

---

## 7. Commit 标准

### 7.1 粒度

```text
1 Ticket = 1 branch = 1 final commit
```

### 7.2 Message

```text
<type>(<module>): <summary>

<outcome paragraph>

Acceptance:
- AC-01: <verified behavior>
- AC-02: <verified behavior>

Ticket: T-03-01
Spec: docs/prd/specs/03-generation-pipeline/spec.md@3
Design: docs/adr/0001-hybrid-product-image-generation.md@1
Snapshot: <snapshot_tree>
Test-Run: <test_run_id>
Test-Evidence: .herdr/runs/T-03-01/evidence/summary.json
```

规则：

- type 使用 `feat`、`fix`、`refactor`、`perf`、`test`、`build`、`chore`、`docs`。
- scope 使用 Ticket 的 `module`。
- subject 使用祈使句，长度不超过 72 字符。
- body 每行不超过 72 字符。
- `Ticket`、`Spec`、`Design`、`Snapshot` 是必需的机器字段。
- breaking change 使用 `type(scope)!:` 与 `BREAKING CHANGE:` trailer。

### 7.3 文件边界

Commit 包含：

- Ticket 范围内的源码。
- Ticket 行为对应的测试。
- Ticket 明确要求的配置或迁移文件。
- 必要的生成文件。

`.herdr/`、测试日志、截图、视频、依赖目录和临时产物保留在本地。

### 7.4 Push

| `push_mode` | 行为 |
|---|---|
| `none` | 创建本地 commit |
| `branch` | 创建 commit 并推送 Ticket 分支 |
| `branch_and_pr` | 创建 commit、推送分支、创建 PR |

主分支合并由 Human 或发布流水线执行。

### 7.5 幂等

`@commit` 使用 `ticket_id` 作为幂等键：

1. 查询当前分支是否已有 `Ticket: T-03-01` 的 commit。
2. 已有 commit 时校验 tree、证据和 message。
3. 校验通过时复用 commit 并执行 push 策略。
4. 无 commit 时创建标准 commit。

---

## 8. Herdr 调度

### 8.1 启动检查

```bash
test "${HERDR_ENV:-}" = 1
herdr status
herdr agent list
herdr pane current --current
```

### 8.2 Pane 组织

一个 Supervisor 加四个执行 Agent：

```text
Supervisor
├── @dev
├── @test
├── @bug
└── @commit
```

创建 Pane：

```bash
herdr pane split --current --direction right --cwd "$ACTIVE_WORKTREE" --no-focus
herdr pane split --current --direction down --cwd "$ACTIVE_WORKTREE" --no-focus
```

启动 Agent：

```bash
herdr agent start dev --kind codex --pane <pane-dev>
herdr agent start test --kind codex --pane <pane-test>
herdr agent start bug --kind codex --pane <pane-bug>
herdr agent start commit --kind codex --pane <pane-commit>
```

装载角色：

```bash
herdr agent prompt dev \
  "Read .herdr/agents/dev.role.md and adopt it as your role contract. Reply ROLE_READY." \
  --wait --timeout 180000
```

### 8.3 发送任务

任务通过文件传递：

```text
Read .herdr/agents/<agent>.role.md.
Read .herdr/runs/T-03-01/work.<agent>.json.
Execute the assigned state.
Write the result to .herdr/runs/T-03-01/handoff.<agent>.json.
Reply HANDOFF_WRITTEN.
```

调度命令：

```bash
herdr agent prompt dev \
  "Read .herdr/agents/dev.role.md and .herdr/runs/T-03-01/work.dev.json; execute; write .herdr/runs/T-03-01/handoff.dev.json; reply HANDOFF_WRITTEN." \
  --wait \
  --timeout 1800000

herdr agent get dev
herdr agent read dev --source recent-unwrapped --lines 200
```

### 8.4 Work packet

```json
{
  "schema": "work.v1",
  "ticket_id": "T-03-01",
  "expected_state": "ASSIGNED",
  "agent": "@dev",
  "worktree": "../worktrees/repo/ticket-T-03-01",
  "ticket_file": "docs/prd/specs/03-generation-pipeline/tickets/T-03-01-<slug>.md",
  "spec_ref": "docs/prd/specs/03-generation-pipeline/spec.md@3",
  "design_ref": "docs/adr/0001-hybrid-product-image-generation.md@1",
  "input_handoff": null,
  "output_handoff": ".herdr/runs/T-03-01/handoff.dev.json",
  "deadline": "2026-12-03T12:00:00+08:00"
}
```

---

## 9. 无人值守

### 9.1 Supervisor 循环

```text
while queue has next ticket:
    ticket = claim_next()
    ensure_worktree(ticket)
    lease = create_lease(ticket)
    state = ASSIGNED

    while state not in {CLOSED, ESCALATED, TICKET_BLOCKED}:
        route = transition_table[state]

        if route.owner is agent:
            ensure_agent_idle(route.agent)
            write_task_packet(ticket, route.agent)
            prompt(route.agent, task_packet_path)
            wait(route.agent, timeout)
            handoff = read_handoff(ticket, route.agent)
            validate(handoff)
            state = next_state(state, handoff)
            persist(state, handoff)

        if route.owner is supervisor:
            state = supervisor_action(state)
            persist(state)

    write_ticket_report(ticket)

write_batch_report()
```

### 9.2 阻塞

Agent 进入 `blocked` 时：

1. 读取 `agent get` 与 `agent read`。
2. 区分审批、权限、环境和上下文问题。
3. 将 Ticket 标记 `ESCALATED` 或 `TICKET_BLOCKED`。
4. 保存 blocked 快照与所需人工动作。
5. 按批次策略暂停或跳到独立 Ticket。

### 9.3 停止条件

- Ticket Queue 为空。
- 当前 Ticket 进入 `ESCALATED`。
- 达到批次 Ticket 上限。
- 达到批次时长上限。
- `.herdr/STOP` 文件出现。

### 9.4 幂等恢复

恢复时复用相同：

- `ticket_id`
- `spec_ref`
- handoff 路径
- `snapshot_tree`

Supervisor 先读取已有状态与 handoff，再决定是否重新提示 Agent。

---

## 10. 总管理 Agent 启动指令

```text
You are the Supervisor for the Herdr Agent Loop.

Read:
- docs/agents/HERDR_TICKET_LOOP_OPERATIONS_SPEC.md
- docs/prd/specs/**/tickets/*.md
- docs/prd/specs/**/spec.md
- .herdr/runs/*/state.json

Own:
- ticket state
- agent routing
- handoff validation
- retry and escalation
- batch report

Run the queue sequentially.
Route each state through herdr agent prompt / wait / read.
Treat handoff files as the source of truth.
Continue until the queue is empty, a stop file exists, or the batch limit is reached.
Write the batch report to .herdr/reports/.
```

---

## 11. 文档交付方式

完整文档交给 Supervisor。

执行 Agent 接收以下切片：

- `@dev`：第 3、4、5.2、6、7 节。
- `@test`：第 3、4、5.3、6、7 节。
- `@bug`：第 3、4、5.4、6、7 节。
- `@commit`：第 3、4、5.5、6、7 节。

Human 使用第 1、8、9、10 节完成启动、监控和异常介入。

---

## 12. Definition of Done

Ticket 进入 `CLOSED` 需要满足：

- 全部 acceptance 通过。
- 测试证据完整。
- `snapshot_tree` 与提交快照一致。
- 标准 commit 已生成。
- commit trailer 完整。
- push 策略满足。
- `state.json` 与 handoff 完整。

