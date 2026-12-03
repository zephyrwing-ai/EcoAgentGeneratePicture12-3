# SPEC-01 账号、权限与后台

状态：ready-for-agent  
父 PRD：[PRD-03 用户角色与权限](../../PRD-03-用户角色与权限.md)、[PRD-04 核心业务流程](../../PRD-04-核心业务流程.md)、[PRD-09 历史记录与后台](../../PRD-09-历史记录与后台.md)、[PRD-10 非功能需求](../../PRD-10-非功能需求.md)、[PRD-11 验收标准与测试场景](../../PRD-11-验收标准与测试场景.md)

所属工单：[T-01-01](./tickets/T-01-01-auth-session-shell.md)、[T-01-02](./tickets/T-01-02-account-lifecycle.md)、[T-01-03](./tickets/T-01-03-history-products-lifecycle.md)、[T-01-04](./tickets/T-01-04-admin-operations.md)

依赖：PostgreSQL、生成任务只读查询  
被依赖：02、03、04

## 1. 目标

本模块提供登录、会话、账号生命周期、角色权限、用户历史、管理员全局记录、使用统计和审计。

## 2. 边界

负责：

- 引导管理员初始化。
- 普通账号创建、停用、启用和重置密码。
- 用户名密码登录与注销。
- 本人昵称、密码和会话。
- 用户任务历史查询。
- 管理员全局任务、账号、统计和审计查询。
- 跨用户素材访问审计。

生成任务的创建、状态、重试和软删除由模块 03 负责。

## 3. 账号规则

```text
role = user | admin
status = active | disabled
```

- 用户名 3 至 32 个字符，保持全局唯一和大小写折叠。
- 密码 10 至 128 个字符，保存 Argon2id 哈希。
- 管理员通过部署配置创建。
- 管理员创建 `user` 角色账号。
- 管理员重置密码后设置 `must_change_password = true`。
- 临时密码有效期 24 小时，用户完成改密后清除有效期。
- 密码修改和重置撤销相关会话。
- 停用账号阻止后续受保护请求。
- 系统保护最后一名启用管理员。

会话使用服务端记录。Cookie 名称为 `eco_session`，属性为 `HttpOnly`、`SameSite=Lax`、`Path=/`，HTTPS 部署使用 `Secure`。空闲有效期 7 天，绝对有效期 30 天。

## 4. 历史与统计

### 4.1 用户历史

按创建时间倒序展示本人任务，支持：

- 商品形态。
- 任务状态。
- 时间范围。
- 价格呈现状态。
- 备注搜索。
- 商品名称搜索。
- 商品标识筛选。

列表返回任务编号、商品缩略图、名称、形态、状态、输出规格、成功图片数、创建时间、完成时间和备注。

### 4.2 管理员全局记录

管理员在上面的筛选基础上增加：

- 用户。
- 账号状态。
- 模型。
- 错误类型。

管理员详情增加账号、Provider 调用、模型、参数摘要和用量。

### 4.3 使用概览

直接使用 PostgreSQL 聚合：

- 用户总数与最近 30 天活跃用户。
- 任务总数与今日任务数。
- `succeeded`、`partial`、`failed` 数量。
- 图片、转写和 Provider 调用数量。
- 最近 30 天趋势。
- 常用商品形态。
- 常见失败原因。

MVP 数据量为 50 个账号，统计使用事务表查询，不建立额外聚合表。

### 4.4 系统状态

管理员查看 Worker 心跳、任务积压、PostgreSQL、MinIO 和 Provider 配置状态。健康检查与计费调用保持独立。

## 5. 审计

审计采用追加写入：

```ts
type AuditEvent = {
  id: string;
  actorUserId: string | null;
  action: string;
  targetType: "user" | "product" | "asset" | "job" | "output";
  targetId: string;
  result: "success" | "failure";
  ipAddress: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};
```

事件：

- 登录成功、登录失败。
- 创建、停用、启用账号。
- 重置密码、修改密码。
- 删除与恢复任务。
- 管理员查看其他用户任务、图片或音频。
- 管理员查看全局记录。

审计写入与应用动作在同一事务完成。敏感字段先脱敏。

## 6. 数据

### 6.1 `users`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `username` | CITEXT | 唯一、非空 |
| `display_name` | TEXT | 非空 |
| `password_hash` | TEXT | 非空 |
| `role` | ENUM | `user`、`admin` |
| `status` | ENUM | `active`、`disabled` |
| `must_change_password` | BOOLEAN | 默认 `false` |
| `password_expires_at` | TIMESTAMPTZ | 可空 |
| `created_by_user_id` | UUID | 可空 |
| `last_login_at` | TIMESTAMPTZ | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |

### 6.2 `sessions`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `user_id` | UUID | 外键 `users.id` |
| `token_hash` | TEXT | 唯一、非空 |
| `csrf_token_hash` | TEXT | 非空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `last_seen_at` | TIMESTAMPTZ | 非空 |
| `expires_at` | TIMESTAMPTZ | 非空 |
| `revoked_at` | TIMESTAMPTZ | 可空 |
| `ip_address` | INET | 可空 |
| `user_agent` | TEXT | 可空 |

### 6.3 `audit_events`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `actor_user_id` | UUID | 可空 |
| `action` | TEXT | 非空 |
| `target_type` | ENUM | 非空 |
| `target_id` | UUID | 非空 |
| `result` | ENUM | `success`、`failure` |
| `ip_address` | INET | 可空 |
| `user_agent` | TEXT | 可空 |
| `metadata_json` | JSONB | 非空 |
| `created_at` | TIMESTAMPTZ | 非空 |

索引：`(actor_user_id, created_at DESC)`、`(action, created_at DESC)`、`(target_type, target_id)`。

## 7. API

### 7.1 会话

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `POST /api/auth/login` | 公开 | 登录并创建会话 |
| `POST /api/auth/logout` | 登录 | 撤销当前会话 |
| `GET /api/auth/session` | 登录 | 返回账号、角色、CSRF Token 与改密状态 |
| `PATCH /api/auth/profile` | 登录 | 修改显示名称 |
| `POST /api/auth/password` | 登录 | 修改本人密码 |

登录按来源地址和用户名限流：15 分钟内 5 次失败后冷却 15 分钟。

### 7.2 管理员账号

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `POST /api/admin/users` | 管理员 | 创建普通账号 |
| `GET /api/admin/users` | 管理员 | 查询账号列表 |
| `PATCH /api/admin/users/:id/status` | 管理员 | 停用或启用账号 |
| `POST /api/admin/users/:id/reset-password` | 管理员 | 生成或设置临时密码 |

重置密码请求：

```json
{
  "mode": "generate"
}
```

`mode` 为 `set` 时携带 `temporaryPassword`。响应返回一次性临时密码与过期时间。

### 7.3 历史与后台

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `GET /api/history/jobs` | 登录 | 查询本人任务 |
| `GET /api/auth/audit` | 登录 | 查询本人安全事件 |
| `GET /api/admin/jobs` | 管理员 | 全局任务筛选 |
| `GET /api/admin/jobs/:id` | 管理员 | 任务详情并记录审计 |
| `GET /api/admin/overview` | 管理员 | 使用概览 |
| `GET /api/admin/health` | 管理员 | 系统状态 |
| `GET /api/admin/audit` | 管理员 | 审计查询 |

历史分页使用 `(createdAt, id)` 游标，默认 20 条，最大 100 条。商品详情通过 `productId` 查询同一历史接口。

## 8. 验收

### AC-ACCOUNT-01 创建账号

管理员提交合法资料后，系统创建普通账号并返回一次性初始密码。

### AC-ACCOUNT-02 重复用户名

同名创建返回 `USERNAME_TAKEN`，原账号保持不变。

### AC-ACCOUNT-03 数据隔离

用户 A 请求用户 B 的任务时返回 `FORBIDDEN`。

### AC-ACCOUNT-04 停用账号

管理员停用账号后，该账号现有会话失效，后续请求返回 `ACCOUNT_DISABLED`。

### AC-ACCOUNT-05 重置密码

用户使用临时密码登录后进入强制改密流程。

### AC-ACCOUNT-06 最后管理员

唯一管理员尝试停用本人账号时返回 `LAST_ADMIN_PROTECTED`。

### AC-ACCOUNT-07 用户历史

普通用户只能看到本人任务，并支持形态、状态、时间和价格筛选。

### AC-ACCOUNT-08 管理员全局查询

管理员可按用户、状态、形态、时间和错误类型筛选全部任务。

### AC-ACCOUNT-09 跨用户审计

管理员打开其他用户任务时，系统返回详情并写入 `cross_user_job_viewed`。

### AC-ACCOUNT-10 使用概览

管理员查看任务数、图片数、转写数、调用数和最近 30 天趋势。

## 9. 测试

- 应用用例测试账号状态、角色守卫和最后管理员保护。
- API 集成测试登录、CSRF、限流、数据隔离和审计。
- PostgreSQL 测试用户名唯一约束、游标分页和统计查询。
- Playwright 覆盖管理员创建账号、登录、停用和改密。

## 10. 追踪

父 PRD：[PRD-03](../../PRD-03-用户角色与权限.md)、[PRD-04](../../PRD-04-核心业务流程.md)、[PRD-09](../../PRD-09-历史记录与后台.md)、[PRD-10](../../PRD-10-非功能需求.md)、[PRD-11](../../PRD-11-验收标准与测试场景.md)

所属工单：[T-01-01 管理员引导、登录会话与应用外壳](./tickets/T-01-01-auth-session-shell.md)、[T-01-02 账号生命周期与强制改密](./tickets/T-01-02-account-lifecycle.md)、[T-01-03 商品库、任务历史与任务复用](./tickets/T-01-03-history-products-lifecycle.md)、[T-01-04 管理员全局记录、统计、审计与系统状态](./tickets/T-01-04-admin-operations.md)

关联 Specs：[SPEC-00](../00-platform/spec.md)、[SPEC-02](../02-product-intake/spec.md)、[SPEC-03](../03-generation-pipeline/spec.md)、[SPEC-04](../04-web-app/spec.md)
