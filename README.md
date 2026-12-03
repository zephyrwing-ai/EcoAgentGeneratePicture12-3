# 箱包电商生图 Agent

本地 Docker Web App。浏览器通过同源 `/api` 访问 API；API 与 Worker 共享领域、契约、数据库、对象存储、图像和 Provider 包。

## Docker 启动

```bash
cp .env.example .env
docker compose up --build -d
```

宿主机只需要 Docker Compose。PostgreSQL、MinIO、数据库迁移、API、Worker 和 Web 全部在容器内运行。

打开 `http://localhost:3000`。健康状态由 `GET /api/health/live`、`GET /api/health/ready` 和 `GET /api/system/status` 提供。

## Docker 内验证

```bash
docker compose config
docker compose --profile tools run --rm --no-deps verify
```

宿主机安装 Node.js 与 pnpm 后可以运行 `pnpm lint`、`pnpm typecheck`、`pnpm test` 和 `pnpm build`。这些命令仅用于 IDE 和本地快速反馈，运行时链路统一使用 Docker。

常规开发与自动化测试使用 `PROVIDER_MODE=mock`。真实火山调用只通过显式 smoke test 执行。
