# T-00-01: 可运行的本地全栈行走骨架

**What to build:** 一套由单一命令启动的 TypeScript monorepo，包含 Web、API、Worker、PostgreSQL、MinIO 与初始化服务。Web 通过同源入口访问 API，API 与 Worker 共享契约、领域、数据库、存储、图像和 Provider 包边界；数据库迁移、私有 Bucket 初始化和 Worker 心跳随启动完成，为后续每个纵向切片提供稳定运行底座。

**Queue order:** 01

**Parent spec:** [SPEC-00 工程基线与跨模块契约](../spec.md)

**Related specs:** [SPEC-01](../../01-account-admin/spec.md)、[SPEC-04](../../04-web-app/spec.md)

**PRD refs:** [PRD-01](../../../PRD-01-产品定义与范围.md)、[PRD-02](../../../PRD-02-已确认决策.md)、[PRD-10](../../../PRD-10-非功能需求.md)、[PRD-11](../../../PRD-11-验收标准与测试场景.md)

**Blocked by:** None (can start immediately)

**Spec refs:** [SPEC-00](../spec.md) §1、§2.1、§4.1、§5.4、§5.5；[SPEC-04](../../04-web-app/spec.md) §3；健康查询见 [SPEC-01](../../01-account-admin/spec.md) §4.4、§7.3。

**Status:** ready-for-agent

- [ ] pnpm workspace 可执行统一的安装、构建、测试和类型检查命令，Web、API、Worker 与共享包均能独立编译。
- [ ] Docker Compose 一条命令启动 Web、API、Worker、PostgreSQL、MinIO 和初始化服务；持久卷、依赖顺序与健康检查均生效。
- [ ] 浏览器只通过同源入口调用 API；每个响应携带请求标识，公共错误遵循统一错误结构。
- [ ] HTTP 响应包含 CSP、`X-Content-Type-Options`、`Referrer-Policy` 与禁止页面嵌入的安全头，生产与本地配置均可验证。
- [ ] 启动流程完成数据库迁移和私有 Bucket 初始化；API、Worker、PostgreSQL 与 MinIO 健康状态可被服务端读取。
- [ ] Worker 定期写入包含实例标识、构建版本、启动时间和最近心跳时间的心跳记录，服务停止与重启后状态可恢复，管理员健康查询读取同一数据源。
- [ ] 基础设施集成测试、最小页面渲染测试和全仓构建在干净环境中通过。
