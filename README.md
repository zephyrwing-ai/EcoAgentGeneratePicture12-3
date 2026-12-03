# 箱包电商生图 Agent

本地 Docker Web App。浏览器通过同源 `/api` 访问 API；API 与 Worker 共享领域、契约、数据库、对象存储、图像和 Provider 包。

## Docker 启动

```bash
cp .env.example .env
docker compose up --build -d
```

宿主机只需要 Docker Compose。PostgreSQL、MinIO、数据库迁移、API、Worker 和 Web 全部在容器内运行。

打开 `http://localhost:3000`。健康状态由 `GET /api/health/live`、`GET /api/health/ready` 和 `GET /api/system/status` 提供。

## 登录与商品录入

首次启动会按 `.env` 中的 `BOOTSTRAP_ADMIN_*` 创建管理员。默认本地配置为：

```text
用户名：admin
密码：eco-local-admin-password
```

登录后进入 `/products`：

- 新建商品草稿。
- 上传正面照与补充参考图，查看质量问题和补拍建议。
- 按分组维护名称、尺寸、材料、性能、价格、平台与合规资料。
- 录制或上传语音，由 Worker 规范化、转写并抽取事实候选。
- 确认事实后，商品在具备名称、形态和合格正面照时进入 `ready`。

管理员也可以使用 `POST /api/admin/users` 创建普通店长账号。商品、素材、录音和转写均按账号隔离。`/account` 支持查看身份、修改显示名称、修改密码、查看本人安全事件和退出登录；其他设备上的会话会在改密后失效。

共享或对外部署时替换 `SESSION_SECRET`、`AUTH_COOKIE_SECURE=true` 与 `BOOTSTRAP_ADMIN_PASSWORD`。当前商品录入的失败恢复和任务历史/后台仍属于后续 SPEC-01、SPEC-03、SPEC-04 工单。

## Docker 内验证

```bash
docker compose config
docker compose --profile tools run --rm --no-deps verify
```

宿主机安装 Node.js 与 pnpm 后可以运行 `pnpm lint`、`pnpm typecheck`、`pnpm test` 和 `pnpm build`。这些命令仅用于 IDE 和本地快速反馈，运行时链路统一使用 Docker。

常规开发与自动化测试使用 `PROVIDER_MODE=mock`。真实火山调用只通过显式 smoke test 执行。
