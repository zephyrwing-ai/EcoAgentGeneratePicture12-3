# SPEC-02 商品录入

状态：ready-for-agent  
父 PRD：[PRD-04 核心业务流程](../../PRD-04-核心业务流程.md)、[PRD-06 商品资料语音与提示词](../../PRD-06-商品资料语音与提示词.md)、[PRD-10 非功能需求](../../PRD-10-非功能需求.md)、[PRD-11 验收标准与测试场景](../../PRD-11-验收标准与测试场景.md)

研究依据：[产品研究与电商素材规范](../../../research/01-产品研究与电商素材规范.md)  
所属工单：[T-02-01](./tickets/T-02-01-product-draft-facts.md)、[T-02-02](./tickets/T-02-02-reference-assets-quality.md)、[T-02-03](./tickets/T-02-03-voice-transcription-facts.md)

依赖：对象存储、Provider Gateway  
被依赖：03、04

## 1. 目标

本模块保存保温包商品资料、字段来源、参考图、录音和转写结果，并让店长确认进入图片的事实。

## 2. 边界

负责：

- 商品创建与编辑。
- 商品形态、资料、价格和场景。
- 字段级来源与确认状态。
- 参考图上传、规范化、缩略图和质量检查。
- 录音上传、格式规范化、转写和失败恢复。
- 从转写抽取事实候选。
- 将确认结果写入商品事实。
- 向生成流水线提供不可变商品快照。

提示词、生成任务和图像合成由模块 03 负责。

## 3. 商品规则

```text
shape = backpack | tote | generic
status = draft | ready | archived
```

- 商品形态由用户确认。新商品默认 `generic`。
- 名称、形态和颜色为必填事实。
- 商品具备名称、形态和一张通过基础检查的正面照后进入 `ready`。
- 价格使用最小货币单位整数和三位 ISO 币种。
- 数值性能保存为“时长 + 测试条件”。
- 商品资料构成提示词与图片文案的唯一事实来源。

字段分组：

| 分组 | 字段 |
| --- | --- |
| 基本 | `name`、`brand`、`shape`、`colors`、`modelNumber` |
| 尺寸 | `lengthCm`、`widthCm`、`heightCm`、`capacityLiters`、`weightGrams`、`mealFit`、`compartmentCount` |
| 材料 | `outerMaterial`、`insulationMaterial`、`liningMaterial`、`closureType`、`carryStructure`、`waterproof` |
| 性能 | `performanceMode`、`durationHours`、`initialTemperatureC`、`ambientTemperatureC`、`thermalSource`、`loadDescription`、`testMethod` |
| 场景 | `useScenes` |
| 价格 | `currentPriceMinor`、`originalPriceMinor`、`currency`、`promotionLabel` |
| 平台 | `targetPlatform` |
| 合规 | `foodContactStatement`、`claimsSource` |

来源：

```text
source_type = user | photo | voice | template | admin
confirmation_status = candidate | confirmed
```

价格、尺寸、容量、材质、保温时长、保冷时长和 Logo 进入图片时保持 `confirmed`。

## 4. 参考图

- 每个商品保存 1 至 12 张参考图。
- 必填用途为 `front`。
- 可选用途为 `side`、`back`、`interior`、`material`、`zipper`、`strap`、`logo`、`lifestyle`、`detail`。
- 格式为 JPEG、PNG、WebP。
- 单文件上限 20 MB。
- 系统保存原图、规范化工作图和最长边 640 像素的 WebP 缩略图。
- 原图按 EXIF 方向纠正。
- 上传接口检查文件签名、解码结果、尺寸和质量。

质量状态：

```text
passed | retake_suggested | replace_required
```

MVP 使用确定性检查覆盖模糊、曝光、主体贴边、尺寸和背景复杂度候选。页面展示问题与补拍建议，用户完成最终确认。

删除商品素材时写入 `deleted_at`。当前商品上传区隐藏该素材，历史任务继续读取对象。对象在关联任务的删除保留期结束后清理。

## 5. 语音与事实

### 5.1 录音

- 接受 WAV、MP3、OGG、Opus、WebM、M4A。
- 单文件上限 50 MB。
- 每件商品可追加多段录音。
- Worker 使用 FFmpeg 转为单声道 OGG Opus、16 kHz。
- 转写语言固定 `zh-CN`。
- 原始录音与规范化音频保存在 MinIO。

```text
recording_status = uploaded | normalizing | transcribing | ready | failed
```

### 5.2 转写

保存 `raw_text` 和 `edited_text`。原始转写保持只读，用户编辑当前文本。转写失败保留录音，并提供重新转写与手动输入。

### 5.3 事实抽取

事实抽取使用 `doubao-seed-2-1-lite-260915`，输出：

```ts
type FactExtractionOutput = {
  candidates: Array<{
    fieldKey: string;
    value: unknown;
    evidenceText: string;
    confidence: number;
    requiresConfirmation: boolean;
  }>;
  missingFields: string[];
};
```

- 字段键限定在商品字段集合。
- 数值转换为标准单位。
- 每项候选保存转写原文证据。
- 候选先进入 `candidate`，用户确认后进入 `confirmed`。
- 价格、时长、容量和材质固定要求确认。

## 6. 数据

### 6.1 `products`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `owner_user_id` | UUID | 外键 `users.id` |
| `name` | TEXT | 非空 |
| `shape` | ENUM | 三种形态 |
| `status` | ENUM | `draft`、`ready`、`archived` |
| `category` | TEXT | `insulated-bag` |
| `brand` | TEXT | 可空 |
| `current_price_minor` | BIGINT | 可空 |
| `original_price_minor` | BIGINT | 可空 |
| `currency` | CHAR(3) | 默认 `CNY` |
| `target_platform` | TEXT | 默认 `douyin` |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |
| `archived_at` | TIMESTAMPTZ | 可空 |

### 6.2 `product_fact_values`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `product_id` | UUID | 外键 |
| `field_key` | TEXT | 与商品组合唯一 |
| `value_json` | JSONB | 非空 |
| `source_type` | ENUM | 五种来源 |
| `source_ref` | TEXT | 可空 |
| `confirmation_status` | ENUM | `candidate`、`confirmed` |
| `confirmed_by_user_id` | UUID | 可空 |
| `confirmed_at` | TIMESTAMPTZ | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |

### 6.3 `product_assets`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `product_id` | UUID | 外键 |
| `owner_user_id` | UUID | 外键 |
| `kind` | ENUM | `original`、`normalized`、`thumbnail`、`cutout` |
| `purpose` | ENUM | 用途集合 |
| `source_asset_id` | UUID | 可空 |
| `object_key` | TEXT | 唯一 |
| `mime_type` | TEXT | 非空 |
| `byte_size` | BIGINT | 非空 |
| `checksum_sha256` | TEXT | 非空 |
| `width` | INTEGER | 非空 |
| `height` | INTEGER | 非空 |
| `quality_status` | ENUM | 三种状态 |
| `quality_issues` | JSONB | 非空数组 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `deleted_at` | TIMESTAMPTZ | 可空 |

### 6.4 `voice_recordings`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `owner_user_id` | UUID | 外键 |
| `product_id` | UUID | 外键 |
| `source_object_key` | TEXT | 唯一 |
| `normalized_object_key` | TEXT | 可空 |
| `mime_type` | TEXT | 非空 |
| `byte_size` | BIGINT | 非空 |
| `duration_ms` | INTEGER | 可空 |
| `checksum_sha256` | TEXT | 非空 |
| `status` | ENUM | 五种录音状态 |
| `error_code` | TEXT | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |

### 6.5 `voice_transcripts`

| 字段 | 类型 | 约束 |
| --- | --- | --- |
| `id` | UUID | 主键 |
| `recording_id` | UUID | 外键 |
| `owner_user_id` | UUID | 外键 |
| `raw_text` | TEXT | 非空 |
| `edited_text` | TEXT | 非空 |
| `candidates_json` | JSONB | 非空 |
| `missing_fields_json` | JSONB | 非空 |
| `model` | TEXT | 非空 |
| `provider_request_id` | TEXT | 可空 |
| `created_at` | TIMESTAMPTZ | 非空 |
| `updated_at` | TIMESTAMPTZ | 非空 |

### 6.6 商品快照

```ts
type ProductSnapshot = {
  productId: string;
  ownerUserId: string;
  name: string;
  shape: "backpack" | "tote" | "generic";
  facts: Array<{
    fieldKey: string;
    value: unknown;
    sourceType: string;
    confirmationStatus: "candidate" | "confirmed";
  }>;
  assets: Array<{
    assetId: string;
    purpose: string;
    objectKey: string;
    checksumSha256: string;
    width: number;
    height: number;
  }>;
  price: {
    currentPriceMinor: number | null;
    originalPriceMinor: number | null;
    currency: string;
    promotionLabel: string | null;
  };
  snapshotVersion: 1;
};
```

## 7. API

| 方法与路径 | 权限 | 行为 |
| --- | --- | --- |
| `POST /api/products` | 登录 | 创建商品草稿 |
| `GET /api/products` | 登录 | 查询本人商品 |
| `GET /api/products/:id` | 所有者或管理员 | 查询商品 |
| `PATCH /api/products/:id` | 所有者 | 修改核心字段 |
| `PUT /api/products/:id/facts` | 所有者 | 保存字段与确认状态 |
| `POST /api/products/:id/assets` | 所有者 | 上传参考图 |
| `PATCH /api/products/:id/assets/:assetId` | 所有者 | 修改用途 |
| `DELETE /api/products/:id/assets/:assetId` | 所有者 | 隐藏素材并保留历史 |
| `GET /api/assets/:assetId/content` | 所有者或管理员 | 受控读取对象 |
| `POST /api/products/:productId/recordings` | 所有者 | 上传录音 |
| `GET /api/recordings/:id` | 所有者或管理员 | 查询录音状态 |
| `GET /api/recordings/:id/audio` | 所有者或管理员 | 播放录音 |
| `POST /api/recordings/:id/transcribe` | 所有者 | 重新规范化与转写 |
| `GET /api/transcripts/:id` | 所有者或管理员 | 查询转写与候选 |
| `PATCH /api/transcripts/:id` | 所有者 | 编辑转写 |
| `POST /api/transcripts/:id/extract` | 所有者 | 重新抽取候选 |
| `POST /api/transcripts/:id/apply` | 所有者 | 应用候选到商品事实 |

上传图片使用 `multipart/form-data`，字段为 `file`、`purpose`、可选 `sourceAssetId`。

管理员读取其他用户商品、图片或录音时写入审计。

## 8. 验收

### AC-INTAKE-01 商品创建

用户上传正面照并确认形态后，商品进入 `ready`。

### AC-INTAKE-02 照片反馈

模糊或贴边照片返回具体问题和补拍建议。

### AC-INTAKE-03 字段来源

语音候选确认后保存来源、确认人和确认时间。

### AC-INTAKE-04 商品快照

创建生成任务后，商品后续修改保持原任务快照不变。

### AC-INTAKE-05 私有素材

用户 A 请求用户 B 的素材时返回 `FORBIDDEN`。

### AC-INTAKE-06 录音上传

浏览器录音与上传文件完成规范化并显示转写状态。

### AC-INTAKE-07 转写编辑

用户查看原始转写、编辑文本和结构化候选。

### AC-INTAKE-08 事实确认

用户确认容量候选后，商品资料保存已确认容量与录音证据。

### AC-INTAKE-09 转写失败

Provider 限流时保留录音，并提供重新转写和手动输入。

### AC-INTAKE-10 追加录音

第二段录音保存独立记录，并把新增候选合并到商品表单。

## 9. 测试

- 商品字段、来源和确认状态使用应用用例测试。
- 上传、缩略图、质量检查和对象键使用 PostgreSQL 与 MinIO 集成测试。
- FFmpeg 规范化使用 WebM、M4A、WAV 固定样本。
- Provider Mock 覆盖转写成功、超时、限流和结构无效。
- 事实抽取验证 Schema、单位转换和证据。
- 数据隔离与管理员审计使用 API 集成测试。

## 10. 追踪

父 PRD：[PRD-04](../../PRD-04-核心业务流程.md)、[PRD-06](../../PRD-06-商品资料语音与提示词.md)、[PRD-10](../../PRD-10-非功能需求.md)、[PRD-11](../../PRD-11-验收标准与测试场景.md)

研究依据：[产品研究与电商素材规范](../../../research/01-产品研究与电商素材规范.md)

所属工单：[T-02-01 商品草稿、字段事实与创建向导](./tickets/T-02-01-product-draft-facts.md)、[T-02-02 参考图上传、质量反馈与商品就绪](./tickets/T-02-02-reference-assets-quality.md)、[T-02-03 录音转写、事实抽取与逐项确认](./tickets/T-02-03-voice-transcription-facts.md)

关联 Specs：[SPEC-00](../00-platform/spec.md)、[SPEC-03](../03-generation-pipeline/spec.md)、[SPEC-04](../04-web-app/spec.md)
