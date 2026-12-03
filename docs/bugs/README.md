# Bug 记录

本目录记录项目审计中发现并已修复的缺陷。每个文件只描述一个缺陷，包含位置、复现方式、根因和验证结果。

## 索引

| 编号 | 严重级别 | 标题 | 状态 |
| --- | --- | --- | --- |
| [BUG-01](./BUG-01-docker-worker-ffmpeg.md) | 高 | Docker Worker 镜像未安装 ffmpeg/ffprobe，语音转写必定失败 | 已修复 |
| [BUG-02](./BUG-02-login-open-redirect.md) | 高 | 登录页 `next` 参数可被用于开放重定向 | 已修复 |
| [BUG-03](./BUG-03-malformed-cookie-500.md) | 中 | 畸形 Cookie 触发 URIError，受保护请求返回 500 | 已修复 |
| [BUG-04](./BUG-04-whitespace-number-zero.md) | 中 | 空白数字输入被解析为 0 并写入商品事实 | 已修复 |
| [BUG-05](./BUG-05-price-clear-not-synced.md) | 中 | 清空已确认价格后商品核心价格仍保留旧值 | 已修复 |
| [BUG-06](./BUG-06-multipart-boundary-truncation.md) | 中 | 文件内容包含 multipart 边界时上传内容被截断 | 已修复 |
| [BUG-07](./BUG-07-runtime-image-missing-openssl.md) | 高 | 运行镜像缺少 OpenSSL，Prisma 查询引擎可能无法加载 | 已修复 |

## 验证命令

```bash
pnpm verify
```

该命令依次执行 lint、typecheck 和全部 workspace 测试。也可以单独运行 `pnpm lint`、`pnpm typecheck`、`pnpm test`。

Docker 相关修复通过检查 `Dockerfile` 的 worker 阶段并重新构建镜像验证。

## 说明

本目录只保存缺陷事实。产品需求仍以 `docs/prd/` 为准，工程规格以 `docs/prd/specs/` 为准。
