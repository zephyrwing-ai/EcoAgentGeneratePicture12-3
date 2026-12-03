# 分诊标签

工程技能使用五个标准分诊角色。本文件定义标准角色与项目本地 Markdown 状态字符串的对应关系。

| 标准角色 | 项目状态 | 含义 |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | 等待维护者评估 |
| `needs-info` | `needs-info` | 等待补充信息 |
| `ready-for-agent` | `ready-for-agent` | 需求明确，可以交由 Agent 执行 |
| `ready-for-human` | `ready-for-human` | 需要由人完成 |
| `wontfix` | `wontfix` | 已决定结束处理 |

技能提到分诊角色时，使用“项目状态”列中的字符串。本地任务完成并验证后，将 `Status:` 更新为 `resolved`。
