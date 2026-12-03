# 模块化单体与独立 Worker

首版使用 TypeScript monorepo 组织 Web、API、Worker 和共享领域包。Web 面向店长与管理员，API 提供鉴权、上传和任务接口，Worker 执行语音转写、商品抠图、场景生成、合成和结果转存。各模块共享契约、领域规则和 Provider 接口，Web 与 API 保持明确的 HTTP 边界，API 与 Worker 通过 PostgreSQL 任务表解耦。

## Considered Options

- 单一 Web 全栈应用：启动简单，长任务与网页生命周期耦合较紧。
- 多个独立微服务：边界清晰，首版部署和联调成本较高。
- 模块化单体与独立 Worker：保留统一领域模型，同时隔离图片生成长任务。

## Consequences

生成任务具备持久化状态、幂等创建、独立重试和单独扩容能力。模块通过应用用例协作，数据库访问集中在 repository，外部 Provider 统一通过接口替换。
