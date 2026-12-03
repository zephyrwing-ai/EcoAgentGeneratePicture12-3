# SPEC-00 工程基线与跨模块契约

状态：ready-for-agent  
更新时间：2026-12-03  
产品形态：本地 Docker Web App  
父 PRD：[PRD-01 产品定义与范围](../../PRD-01-产品定义与范围.md)、[PRD-02 已确认决策](../../PRD-02-已确认决策.md)、[PRD-10 非功能需求](../../PRD-10-非功能需求.md)、[PRD-11 验收标准与测试场景](../../PRD-11-验收标准与测试场景.md)

事实来源：`docs/prd/`、`docs/research/`、`GLOSSARY.md`、`docs/adr/`

## 1. 交付范围

首版 App 使用 Docker Compose 启动，包含 Web、API、Worker、PostgreSQL、MinIO 和 MinIO 初始化服务。用户在桌面或手机浏览器中完成商品录入、语音转写、提示词确认、四图生成、结果下载、历史查询和管理员操作。

MVP 覆盖：

- 引导管理员与管理员创建普通用户。
- 用户名密码登录、账号停用、密码重置和权限隔离。
- 商品资料、参考图、语音转写和事实确认。
- `doubao-seed-2-1-lite-260915` 提示词优化。
- 固定四槽位生成、单张重试和部分完成。
- 真实商品主体、AI 场景与确定性文字合成。
- 单图、整套下载和任务历史。
- 管理员全局记录、使用统计和审计。
- 火山真实 Provider 与本地 Mock Provider。

后续版本覆盖原生 App、PWA、实时语音、批量 SKU、团队权限、审批发布、平台直连、多语言和规则编辑。

## 2. 已确认决策

### 2.1 技术形态

```text
apps/web             Next.js App Router
apps/api             Fastify API
apps/worker          长任务 Worker
packages/contracts   Zod DTO 与 OpenAPI
packages/core        领域规则与用例
packages/db          Prisma、迁移与仓储
packages/storage     MinIO 适配器
packages/imaging     Sharp、Resvg 与合成器
packages/providers   火山与 Mock Provider
infra                Compose、镜像与初始化
```

浏览器只调用同源 `/api`。API 与 Worker 共享领域规则、数据库、存储、图像和 Provider 包。

### 2.2 火山凭证

火山凭证由平台内置。用户零配置使用生成能力，凭证只进入 API 与 Worker 的服务端环境。

配置优先读取服务级 Key：

```text
ARK_API_KEY
MEDIAKIT_API_KEY
SPEECH_API_KEY
```

服务级 Key 为空时使用 `VOLC_API_KEY`。部署允许三项服务共用同一个 Key。

### 2.3 模型

提示词优化固定使用 `doubao-seed-2-1-lite-260915`。事实抽取复用该模型。模型名通过 `ARK_PROMPT_MODEL` 配置，默认值保持为 `doubao-seed-2-1-lite-260915`。

场景生图使用 `doubao-seedream-5-0-flash-260915`，商品抠图使用 AI MediaKit，语音转写使用 `volc.bigasr.auc_turbo`。

### 2.4 生成数量

每个任务固定四个槽位。四个槽位全部成功时进入 `succeeded`；成功一至三个时进入 `partial`；零个成功时进入 `failed`。

每个任务选择一个输出规格：

| 规格 | 比例 | 像素 |
| --- | --- | --- |
| `square_main` | 1:1 | 1600 x 1600 |
| `portrait_main` | 3:4 | 1200 x 1600 |
| `detail_portrait` | 3:4 | 1200 x 1600 |

用户需要多个规格时创建新任务。

### 2.5 图像生产链

最终图由四层组成：

1. 参考图抠出的透明商品主体。
2. AI 生成的场景背景。
3. 已确认资料生成的确定性文字、参数和价格。
4. 品牌 Logo 与规则要求的 AI 标识。

商品主体保持参考图来源。中文文案由确定性排版器渲染。场景只表达环境与氛围。

### 2.6 MinIO 边界

MinIO 是应用私有对象存储。API 与 Worker 从 MinIO 读取对象，通过 Provider Gateway 把输入副本发送给火山，并把返回结果立即下载回 MinIO。

Provider 输入采用服务端上传、Base64、multipart 或临时 TOS 中转。MinIO 保持私有网络边界。外部 Provider 的结果链接在 24 小时有效期内完成转存。

### 2.7 平台规则

MVP 使用内置、版本化、只读的 `ImagePolicy`。任务保存创建时的规则快照。规则覆盖平台、用途、画幅、最小像素、主体占比、文字覆盖率、Logo 区域、AI 标识、二维码、生效日期和官方链接。

## 3. 模块划分

| 模块 | 责任 |
| --- | --- |
| [01 账号、权限与后台](../01-account-admin/spec.md) | 登录、会话、账号、权限、历史查询、统计、审计 |
| [02 商品录入](../02-product-intake/spec.md) | 商品资料、参考图、语音转写、事实确认 |
| [03 生成流水线](../03-generation-pipeline/spec.md) | 提示词、Provider、任务队列、四图合成、价格版本 |
| [04 Web App](../04-web-app/spec.md) | 路由、创建向导、进度、结果、后台页面、可访问性 |

依赖方向：

```text
Web App
  -> API use cases
      -> Account / Admin
      -> Product Intake
      -> Generation Pipeline
          -> Provider Gateway
          -> Object Storage
Worker
  -> Generation Pipeline
```

提示词规划、Provider Gateway、任务编排和图像合成属于生成流水线的内部接缝，各司其职并共享同一任务契约。

## 4. 跨模块契约

### 4.1 HTTP

- 路径统一为 `/api/*`。
- 请求使用 `X-Request-Id`。
- 创建任务使用 `Idempotency-Key`。
- 任务查询使用 `ETag` 与 `If-None-Match`。
- 草稿保存使用 `If-Match`。
- 状态修改校验 Origin 与 CSRF Token。

公共错误：

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "当前账号无法访问该资源。",
    "requestId": "req_...",
    "details": {}
  }
}
```

| 代码 | HTTP | 含义 |
| --- | --- | --- |
| `AUTH_REQUIRED` | 401 | 会话缺失或失效 |
| `FORBIDDEN` | 403 | 权限不足 |
| `ACCOUNT_DISABLED` | 403 | 账号停用 |
| `NOT_FOUND` | 404 | 资源不存在或已隐藏 |
| `CONFLICT` | 409 | 当前状态与操作冲突 |
| `VALIDATION_FAILED` | 422 | 输入校验失败 |
| `RATE_LIMITED` | 429 | 请求频率过高 |
| `INTERNAL_ERROR` | 500 | 系统错误 |
| `PROVIDER_UNAVAILABLE` | 503 | 外部服务繁忙 |

### 4.2 数据所有权

- 普通用户的商品、录音、提示词、任务、输出和统计限定本人。
- 管理员读取全局数据。
- 管理员读取其他用户任务、图片或音频时写入审计。
- MinIO 对象只通过受控素材接口读取。
- 数据库保存对象键、校验和、MIME、尺寸与所有权。

### 4.3 任务状态

```text
queued -> preparing -> generating -> compositing -> saving
   |          |             |             |           |
   |          +-------------+-------------+-----------+-> failed
   |                                                +-> partial
   |                                                +-> succeeded
   +-> cancelled
partial -> succeeded
```

任务在四个槽位全部进入终态后计算结果。`partial` 在单张重试成功后进入 `succeeded`。

### 4.4 快照

任务创建时冻结商品资料、参考图、转写摘要、提示词、生成计划、模板、输出规格、价格、规则版本、模型名称和用户时区。

任务执行读取快照。商品后续修改只影响新任务。

## 5. 质量与安全

### 5.1 性能

- 首页数据在正常网络下 2 秒内可用。
- 任务页可见时每 2 秒轮询一次。
- 四图任务目标 5 分钟内完成。
- 单张失败只影响对应槽位。
- 图片列表使用缩略图与懒加载。

### 5.2 容量

MVP 按 50 个账号、每账号 100 件商品、每件商品 20 个任务设计。PostgreSQL 与 MinIO 使用持久卷。

### 5.3 可靠性

- 任务状态持久化在 PostgreSQL。
- Worker 使用租约和 `FOR UPDATE SKIP LOCKED` 领取任务。
- 每账号最多一个执行中任务。
- Worker 重启后继续租约过期任务。
- 外部结果成功写入 MinIO 后任务才进入完成状态。

### 5.4 安全

- 密码使用 Argon2id。
- 会话 Cookie 使用 `HttpOnly`、`SameSite=Lax`，HTTPS 部署启用 `Secure`。
- 上传检查文件签名、MIME、大小和解码结果。
- MinIO Bucket 保持私有。
- 密钥、密码、签名 URL、原始音频和完整提示词从日志移除。
- 响应包含 CSP、`X-Content-Type-Options`、`Referrer-Policy` 和禁止页面嵌入的响应头。

### 5.5 运维

- Docker Compose 一条命令启动完整应用。
- 启动前执行数据库迁移和 MinIO 初始化。
- 管理员通过部署配置创建。
- 提供健康检查、备份、恢复和恢复演练命令。
- 管理员可查看 Worker、PostgreSQL、MinIO 与 Provider 配置状态。

## 6. 测试

### 6.1 单元

- 账号状态、密码规则和权限裁剪。
- 商品字段、事实快照和价格格式。
- 任务状态机、幂等和槽位推导。
- 提示词事实校验与模板回退。
- 排版测量、文字溢出和规则覆盖率。

### 6.2 集成

- PostgreSQL 与 MinIO 持久化。
- 登录、权限、软删除和审计。
- Worker 领取、租约恢复、单张重试和部分完成。
- Provider Contract Test 同时运行 Mock 与真实适配器。
- 价格更新复用主体与场景对象。

### 6.3 端到端

1. 管理员创建账号。
2. 普通用户登录并上传商品照片。
3. 用户确认资料、录音和事实。
4. 用户优化并编辑提示词。
5. 页面展示四图进度与结果。
6. 用户修改价格、下载和复用任务。
7. 管理员查看全局记录、统计和审计。

### 6.4 真实验收

真实火山调用通过显式 smoke test 执行，覆盖转写、抠图、场景生图、结果转存、超时和限流。自动化构建固定使用 Mock Provider。

视觉验收使用固定字体与 Golden Test 验证合成器；真实商品另行记录人工评分。

## 7. 追踪

父 PRD：[PRD-01](../../PRD-01-产品定义与范围.md)、[PRD-02](../../PRD-02-已确认决策.md)、[PRD-10](../../PRD-10-非功能需求.md)、[PRD-11](../../PRD-11-验收标准与测试场景.md)

所属工单：[T-00-01 可运行的本地全栈行走骨架](./tickets/T-00-01-local-stack-foundation.md)、[T-00-02 运维可靠性、容量与真实 Provider 放行](./tickets/T-00-02-operations-capacity-real-provider.md)

关联 Specs：[SPEC-01](../01-account-admin/spec.md)、[SPEC-02](../02-product-intake/spec.md)、[SPEC-03](../03-generation-pipeline/spec.md)、[SPEC-04](../04-web-app/spec.md)

领域术语以 `GLOSSARY.md` 为唯一来源，架构决策以 `docs/adr/` 为唯一来源。工程目录不再单独保存 domain 或 architecture 副本。
