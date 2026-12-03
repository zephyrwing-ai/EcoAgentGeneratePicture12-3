# SPEC-03 生成流水线

状态：ready-for-agent  
父 PRD：[PRD-04 核心业务流程](../../PRD-04-核心业务流程.md)、[PRD-06 商品资料语音与提示词](../../PRD-06-商品资料语音与提示词.md)、[PRD-07 保温包装图模板](../../PRD-07-保温包装图模板.md)、[PRD-08 生成任务与异常](../../PRD-08-生成任务与异常.md)、[PRD-10 非功能需求](../../PRD-10-非功能需求.md)、[PRD-11 验收标准与测试场景](../../PRD-11-验收标准与测试场景.md)

所属工单：[T-03-01](./tickets/T-03-01-provider-gateway-storage-boundary.md)、[T-03-02](./tickets/T-03-02-prompt-planning.md)、[T-03-03](./tickets/T-03-03-generation-options-jobs-queue.md)、[T-03-04](./tickets/T-03-04-worker-four-slot-execution.md)、[T-03-05](./tickets/T-03-05-subject-scene-pipeline.md)、[T-03-06](./tickets/T-03-06-deterministic-compositor-policy.md)、[T-03-07](./tickets/T-03-07-retry-recovery-partial.md)、[T-03-08](./tickets/T-03-08-price-versioning.md)

依赖：02 商品录入、PostgreSQL、MinIO、火山与 Mock Provider  
被依赖：01、04

## 1. 目标

本模块把已确认商品事实、语音卖点和用户消息组织成提示词与生成计划，创建可恢复的四槽位任务，调用火山 Provider 生成场景，并使用确定性合成器输出电商图片。

## 2. 内部职责

| 职责 | 说明 |
| --- | --- |
| Prompt Planner | `doubao-seed-2-1-lite-260915` 规划四槽位提示词、文案和场景 |
| Provider Gateway | 凭证、输入暂存、火山调用、错误归一化与结果转存 |
| Job Orchestrator | 草稿、幂等、队列、状态、重试、价格版本与下载 |
| Renderer | 商品主体、场景、文字、Logo 和 AI 标识的确定性合成 |

内部职责共享同一任务契约，业务模块只依赖生成流水线的应用用例。

## 3. 提示词规划

### 3.1 输入

```ts
type PromptPlanningInput = {
  product: ProductSnapshot;
  transcriptSummary: VoiceSummary[];
  preferenceSummary: {
    preferredStyles: string[];
    preferredScenes: string[];
    preferredComposition: string[];
  };
  userMessage: string;
  templateKey: "backpack" | "tote" | "generic";
  outputProfile: "square_main" | "portrait_main" | "detail_portrait";
  policy: ImagePolicySnapshot;
  pricePresentation: { enabled: boolean; targetSlotKeys: string[] };
};
```

偏好摘要来自该用户最近成功任务，不建立独立偏好表。

### 3.2 输出

```ts
type GenerationPlan = {
  schemaVersion: 1;
  templateKey: "backpack" | "tote" | "generic";
  outputProfile: "square_main" | "portrait_main" | "detail_portrait";
  policyVersion: string;
  visualDirection: {
    style: string;
    palette: string[];
    lighting: string;
    camera: string;
    season: string | null;
  };
  slots: Array<{
    slotKey: string;
    scenePrompt: string;
    compositionNotes: string;
    copy: { headline: string; bullets: string[]; priceEnabled: boolean };
    factKeys: string[];
  }>;
  consistencyAnchors: string[];
  missingFactKeys: string[];
};
```

规划固定输出四个槽位。模型负责场景、构图、镜头、光线、色彩与表达；事实值来自已确认商品资料。

### 3.3 版本与编辑

每次优化产生新版本：

```text
source = model | fallback | user_edit
```

用户编辑自然语言提示词后保存 `user_edit` 版本。任务使用编辑文本作为创意指令，同时由结构化事实、槽位和规则覆盖冲突内容。

模型输出通过 JSON Schema 校验。首次失败执行一次结构修复；持续失败切换到确定性模板规划器。模板规划器使用商品形态、已确认事实和规则生成可编辑提示词。

### 3.4 缺失资料

关键字段为售价、保温或保冷时长、容量和外层材料。缺失时生成一条合并追问，用户选择补录或直接生成。直接生成使用定性文案，数字区域保持为空。

## 4. 套图与输出

### 4.1 槽位

| 形态 | 槽位 |
| --- | --- |
| 双肩包 | `hero`、`scene`、`capacity`、`insulation` |
| 托特包 | `hero`、`scene`、`capacity`、`craft` |
| 通用包 | `hero`、`scene`、`feature`、`structure` |

| 槽位 | 任务 |
| --- | --- |
| `hero` | 完整商品与一个核心卖点 |
| `scene` | 真实使用场景 |
| `capacity` | 容量、隔层和装载 |
| `insulation` | 内衬、隔热层、封口和细节 |
| `craft` | 手柄、车线、面料、内衬和五金 |
| `feature` | 用户选择的一个核心功能 |
| `structure` | 内衬、拉链、封口、肩带或手柄 |

### 4.2 输出规格

每个任务选择一个规格并生成四张图：

```text
square_main     1600 x 1600
portrait_main   1200 x 1600
detail_portrait 1200 x 1600
```

主图保存为不透明 PNG，缩略图为 WebP。

## 5. 任务

### 5.1 状态

```text
queued
preparing
generating
compositing
saving
succeeded
partial
failed
cancelled
```

槽位状态：

```text
queued | generating | compositing | succeeded | failed
```

四个槽位全部成功时任务为 `succeeded`；一至三个成功时为 `partial`；零个成功时为 `failed`。

`queued` 可以取消。任务进入 `preparing` 后继续执行。部分完成可以单张重试，全部成功后任务进入 `succeeded`。

### 5.2 并发

- 每个账号最多一个执行中的任务。
- 执行中状态为 `preparing`、`generating`、`compositing`、`saving`。
- 新任务保持 `queued`，按创建时间领取。
- 数据库使用部分唯一索引保证账号级并发。

### 5.3 幂等

创建请求携带 `Idempotency-Key`。唯一约束为 `(owner_user_id, idempotency_key)`。

同一键和同一请求摘要返回首次任务；同一键和不同摘要返回 `IDEMPOTENCY_KEY_REUSED`。

### 5.4 队列与恢复

Worker 使用事务和 `FOR UPDATE SKIP LOCKED` 领取 `queued` 或租约过期任务。租约 60 秒，每 20 秒续约。

Worker 重启后复用已保存的商品主体、场景和输出版本，继续未完成阶段。

### 5.5 重试

超时、网络错误、限流和临时服务错误最多重试 3 次，使用指数退避与抖动。照片主体缺失、资料错误、内容拒绝和权限错误进入永久失败。

单张重试只执行失败槽位。修改提示词或资料时创建新任务。

### 5.6 软删除

终态任务可以软删除。`queued` 任务先取消再删除。执行中任务完成后再提供删除入口。

删除后二进制对象由 `DELETED_BINARY_RETENTION_DAYS` 控制，默认保留 30 天。管理员可以在保留期内恢复任务。保留期后恢复任务与版本元数据，结果区域标记对象已清理。

## 6. Provider Gateway

### 6.1 能力

| 能力 | 模型或资源 |
| --- | --- |
| 提示词与事实抽取 | `doubao-seed-2-1-lite-260915` |
| 语音转写 | `volc.bigasr.auc_turbo` |
| 商品抠图 | AI MediaKit `remove-image-background` |
| 场景生图 | `doubao-seedream-5-0-flash-260915` |

### 6.2 凭证

优先读取 `ARK_API_KEY`、`MEDIAKIT_API_KEY`、`SPEECH_API_KEY`。服务级配置为空时读取 `VOLC_API_KEY`。

配置项：

```text
PROVIDER_MODE=mock|volcengine
VOLC_API_KEY
ARK_API_KEY
MEDIAKIT_API_KEY
SPEECH_API_KEY
ARK_BASE_URL
ARK_PROMPT_MODEL=doubao-seed-2-1-lite-260915
ARK_IMAGE_MODEL=doubao-seedream-5-0-flash-260915
VOLC_ASR_RESOURCE_ID=volc.bigasr.auc_turbo
VOLC_INPUT_STAGING=provider_upload|tos
TOS_ENDPOINT
TOS_REGION
TOS_BUCKET_STAGING
TOS_ACCESS_KEY
TOS_SECRET_KEY
```

真实模式缺少凭证时服务启动失败。密钥只存在 API 与 Worker 环境。

### 6.3 输入与输出

API 或 Worker 从 MinIO 读取对象，通过 Provider 上传、Base64、multipart 或短期 TOS 暂存发送输入。MinIO 保持私有。

Provider 返回 URL 时，Worker 立即：

1. 校验 MIME 和大小。
2. 计算 SHA-256。
3. 写入 MinIO。
4. 回读对象并确认存在。

完成状态以 MinIO 写入成功为前提。

### 6.4 错误

| 代码 | 重试 |
| --- | --- |
| `PROVIDER_AUTH_FAILED` | 否 |
| `PROVIDER_QUOTA_EXCEEDED` | 否 |
| `PROVIDER_RATE_LIMITED` | 是 |
| `PROVIDER_TIMEOUT` | 是 |
| `PROVIDER_UNAVAILABLE` | 是 |
| `PROVIDER_CONTENT_REJECTED` | 否 |
| `PROVIDER_INVALID_INPUT` | 否 |
| `PROVIDER_INVALID_OUTPUT` | 是，最多一次结构修复 |

### 6.5 Mock

Mock Provider 支持 `success`、`partial_success`、`timeout`、`rate_limited`、`content_rejected` 和 `invalid_output`。自动化测试固定 Mock，真实 smoke test 显式执行。

## 7. 图像合成

### 7.1 商品主体

`hero`、`scene`、`capacity`、`feature` 优先使用正面照；细节槽位优先使用对应用途照片，照片可用时采用真实细节。

系统调用背景移除生成透明 PNG，校验 Alpha、主体占比和边缘。同一源图校验和已有主体时复用缓存。

商品主体只执行抠图、缩放、裁切、色彩空间和明度匹配。商品颜色、结构、纹理、五金、配件和 Logo 保持参考图来源。

### 7.2 场景

四个槽位共享季节、主色板、光线方向、色温、镜头高度和背景复杂度。场景生成只负责环境与氛围。

### 7.3 文字与 Logo

- 使用内置 Noto Sans SC 500、700、900。
- 中文标题、短句、参数和价格由确定性排版器渲染。
- 价格使用 `Intl.NumberFormat("zh-CN")` 与币种格式化。
- 性能数字与条件成组出现。
- Logo 使用商品 `logo` 素材，放置在左上安全区。
- 规则要求时，在右下角渲染“AI生成”标识。

### 7.4 规则

合成器校验：

- 主图像素下限。
- 主体安全区与面积。
- 文字覆盖率。
- Logo 区域。
- 文字框边界。
- AI 标识。
- QR 区域。

首次失败执行布局重排，持续失败返回 `POLICY_LAYOUT_FAILED`。

### 7.5 价格版本

已完成任务可以更新价格：

1. 读取当前版本的主体层、场景层和合成清单。
2. 替换价格节点。
3. 重新计算文字布局并合成。
4. 保存新版本对象与清单。

价格更新复用主体和场景，Provider 调用次数保持为零。旧版本继续可查。

## 8. 数据

### 8.1 `prompt_versions`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `owner_user_id` | UUID | 外键 |
| `product_id` | UUID | 外键 |
| `draft_id` | UUID | 可空 |
| `version_no` | INTEGER | 按业务草稿递增 |
| `source` | ENUM | `model`、`fallback`、`user_edit` |
| `model` | TEXT | 非空 |
| `input_snapshot` | JSONB | 非空 |
| `plan_json` | JSONB | 非空 |
| `rendered_prompt` | TEXT | 非空 |
| `creative_prompt_override` | TEXT | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |

唯一约束：`(draft_id, version_no)`。

### 8.2 `generation_drafts`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `owner_user_id` | UUID | 外键 |
| `product_id` | UUID | 可空 |
| `current_step` | ENUM | `photos`、`shape`、`facts`、`prompt`、`options` |
| `state_json` | JSONB | 非空 |
| `revision` | INTEGER | 非空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |
| `expires_at` | TIMESTAMPTZ | 可空 |

草稿使用修订号乐观锁，默认保留 30 天，每次保存顺延。

### 8.3 `generation_jobs`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `owner_user_id` | UUID | 外键 |
| `product_id` | UUID | 外键 |
| `source_job_id` | UUID | 可空 |
| `status` | ENUM | 九种任务状态 |
| `template_key` | ENUM | 三种形态 |
| `output_profile` | ENUM | 三种规格 |
| `idempotency_key` | TEXT | 与用户组合唯一 |
| `request_hash` | TEXT | 非空 |
| `facts_snapshot` | JSONB | 非空 |
| `assets_snapshot` | JSONB | 非空 |
| `prompt_snapshot` | JSONB | 非空 |
| `policy_snapshot` | JSONB | 非空 |
| `price_snapshot` | JSONB | 非空 |
| `provider_mode` | ENUM | `mock`、`volcengine` |
| `provider_config_snapshot` | JSONB | 非空，移除密钥 |
| `attempt_count` | INTEGER | 默认 0 |
| `error_code` | TEXT | 可空 |
| `error_message` | TEXT | 可空 |
| `locked_by` | TEXT | 可空 |
| `locked_until` | TIMESTAMPTZ | 可空 |
| `heartbeat_at` | TIMESTAMPTZ | 可空 |
| `queued_at` | TIMESTAMPTZ | 非空 |
| `started_at` | TIMESTAMPTZ | 可空 |
| `finished_at` | TIMESTAMPTZ | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |
| `deleted_at` | TIMESTAMPTZ | 可空 |
| `note` | TEXT | 可空 |

执行中唯一索引：

```sql
CREATE UNIQUE INDEX one_active_job_per_user
ON generation_jobs (owner_user_id)
WHERE status IN ('preparing', 'generating', 'compositing', 'saving');
```

### 8.4 `generation_outputs`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `job_id` | UUID | 外键 |
| `slot_key` | TEXT | 与任务组合唯一 |
| `position` | SMALLINT | 1 至 4 |
| `status` | ENUM | 五种槽位状态 |
| `current_version_id` | UUID | 可空 |
| `attempt_count` | INTEGER | 默认 0 |
| `error_code` | TEXT | 可空 |
| `error_message` | TEXT | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |

### 8.5 `generation_output_versions`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `output_id` | UUID | 外键 |
| `version_no` | INTEGER | 与输出组合唯一 |
| `reason` | ENUM | `initial`、`slot_retry`、`price_update` |
| `status` | ENUM | `rendering`、`ready`、`failed` |
| `object_key` | TEXT | 可空 |
| `thumbnail_object_key` | TEXT | 可空 |
| `manifest_object_key` | TEXT | 可空 |
| `width` | INTEGER | 可空 |
| `height` | INTEGER | 可空 |
| `checksum_sha256` | TEXT | 可空 |
| `render_manifest` | JSONB | 非空 |
| `created_at` | TIMESTAMPTZ | 非空 |

### 8.6 `generation_job_events`

```text
id
job_id
output_id
event_type
from_status
to_status
message
metadata_json
created_at
```

### 8.7 `provider_calls`

```text
id
owner_user_id
job_id
recording_id
kind
provider
model
request_id
status
latency_ms
input_units
output_units
normalized_error_code
raw_error_summary
created_at
finished_at
```

调用记录移除密钥、完整输入、签名 URL 和原始音频。

## 9. API

### 9.1 提示词与草稿

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `POST /api/prompt-versions/optimize` | 所有者 | 生成或重新生成四槽位提示词 |
| `GET /api/prompt-versions/:id` | 所有者或管理员 | 查询提示词版本 |
| `PATCH /api/prompt-versions/:id` | 所有者 | 保存用户编辑 |
| `GET /api/image-policies/current` | 登录 | 查询当前规则 |
| `POST /api/generation-drafts` | 登录 | 创建草稿 |
| `GET /api/generation-drafts/:id` | 所有者 | 读取草稿 |
| `PUT /api/generation-drafts/:id` | 所有者 | 保存草稿 |
| `DELETE /api/generation-drafts/:id` | 所有者 | 删除草稿 |

### 9.2 任务

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `POST /api/generation-jobs` | 登录 | 创建任务 |
| `GET /api/generation-jobs` | 所有者 | 查询本人任务 |
| `GET /api/generation-jobs/:id` | 所有者或管理员 | 查询任务 |
| `POST /api/generation-jobs/:id/cancel` | 所有者 | 取消排队任务 |
| `POST /api/generation-jobs/:id/outputs/:outputId/retry` | 所有者 | 单张重试 |
| `PATCH /api/generation-jobs/:id/outputs/:outputId/price` | 所有者 | 更新价格版本 |
| `GET /api/generation-jobs/:id/outputs/:outputId/versions` | 所有者或管理员 | 查询版本 |
| `PATCH /api/generation-jobs/:id/note` | 所有者 | 更新备注 |
| `DELETE /api/generation-jobs/:id` | 所有者 | 软删除终态任务 |
| `POST /api/generation-jobs/:id/reuse` | 所有者 | 基于任务创建草稿 |
| `GET /api/generation-jobs/:id/download` | 所有者或管理员 | 下载整套 ZIP |
| `POST /api/admin/jobs/:id/restore` | 管理员 | 恢复软删除任务 |

任务响应包含队列序号、预计等待、四槽位状态和当前版本。页面使用 `ETag` 获取 304 响应。

### 9.3 错误

| 代码 | 场景 |
| --- | --- |
| `PRODUCT_NOT_READY` | 商品缺少名称、形态或正面照 |
| `PROMPT_VERSION_REQUIRED` | 缺少最终提示词 |
| `DRAFT_REVISION_CONFLICT` | 草稿已更新 |
| `IDEMPOTENCY_KEY_REUSED` | 同一幂等键使用不同请求 |
| `JOB_NOT_CANCELLABLE` | 任务已进入执行阶段 |
| `OUTPUT_NOT_RETRYABLE` | 槽位状态不允许重试 |
| `PRICE_REQUIRED` | 开启价格但缺少售价 |
| `JOB_DELETE_CONFLICT` | 任务尚未进入终态 |
| `DOWNLOAD_NOT_READY` | 暂无可下载结果 |

## 10. 验收

### AC-PIPELINE-01 提示词

系统使用 `doubao-seed-2-1-lite-260915` 返回四槽位计划和自然语言提示词。

### AC-PIPELINE-02 事实约束

容量文案与已确认 12 升一致，冲突值由事实替换。

### AC-PIPELINE-03 缺失资料

关键资料缺失时返回一条合并追问，并支持补录或直接生成。

### AC-PIPELINE-04 模型回退

文本模型超时后使用模板规划器并标记 `fallback`。

### AC-PIPELINE-05 创建任务

合法输入在单一事务中创建任务与四个槽位。

### AC-PIPELINE-06 重复提交

同一幂等键和同一请求返回首次任务。

### AC-PIPELINE-07 并发排队

账号已有执行中任务时，第二个任务进入 `queued`。

### AC-PIPELINE-08 四图成功

四个槽位成功时任务进入 `succeeded` 并展示四张图。

### AC-PIPELINE-09 部分完成

三个成功、一个失败时任务进入 `partial`，成功图片可下载。

### AC-PIPELINE-10 单张重试

失败槽位重试成功后只更新该槽位，任务进入 `succeeded`。

### AC-PIPELINE-11 取消

排队任务取消后进入 `cancelled`，Provider 调用次数为零。

### AC-PIPELINE-12 刷新恢复

刷新任务页后恢复阶段、槽位和已完成图片。

### AC-PIPELINE-13 Worker 恢复

Worker 重启后复用已完成阶段并继续任务。

### AC-PIPELINE-14 商品主体

结果页可以对照参考图、透明主体和最终图。

### AC-PIPELINE-15 价格更新

价格更新复用主体与场景，仅重新合成价格版本。

### AC-PIPELINE-16 Provider 边界

火山输入来自服务端副本，MinIO 保持私有。

## 11. 测试

- 状态机使用表驱动测试覆盖合法迁移。
- 幂等、并发和队列使用 PostgreSQL 并发测试。
- Provider Contract Test 同时覆盖 Mock 与真实适配器。
- Prompt Planner 测试 Schema、事实约束、编辑和回退。
- Renderer 使用固定图层、字体和规则做 Golden Test。
- 价格更新比较主体与场景校验和。
- 下载测试 ZIP 内容和部分完成清单。

## 12. 追踪

父 PRD：[PRD-04](../../PRD-04-核心业务流程.md)、[PRD-06](../../PRD-06-商品资料语音与提示词.md)、[PRD-07](../../PRD-07-保温包装图模板.md)、[PRD-08](../../PRD-08-生成任务与异常.md)、[PRD-10](../../PRD-10-非功能需求.md)、[PRD-11](../../PRD-11-验收标准与测试场景.md)

所属工单：[T-03-01 网关与私有对象边界](./tickets/T-03-01-provider-gateway-storage-boundary.md)、[T-03-02 四槽位提示词规划与缺失资料追问](./tickets/T-03-02-prompt-planning.md)、[T-03-03 输出选项、任务创建与排队进度](./tickets/T-03-03-generation-options-jobs-queue.md)、[T-03-04 Worker 四槽位执行与版本持久化](./tickets/T-03-04-worker-four-slot-execution.md)、[T-03-05 商品主体保真与共享场景生成](./tickets/T-03-05-subject-scene-pipeline.md)、[T-03-06 确定性中文合成与图像规则](./tickets/T-03-06-deterministic-compositor-policy.md)、[T-03-07 失败分类、部分完成、单张重试与 Worker 恢复](./tickets/T-03-07-retry-recovery-partial.md)、[T-03-08 价格版本更新与零场景调用](./tickets/T-03-08-price-versioning.md)

关联 Specs：[SPEC-00](../00-platform/spec.md)、[SPEC-01](../01-account-admin/spec.md)、[SPEC-02](../02-product-intake/spec.md)、[SPEC-04](../04-web-app/spec.md)
