# BUG-07 运行镜像缺少 OpenSSL，Prisma 查询引擎可能无法加载

- 严重级别：高
- 状态：已修复
- 位置：`Dockerfile`（`build` 阶段）

## 现象

构建镜像时 Prisma 输出警告：

```text
prisma:warn Prisma failed to detect the libssl/openssl version to use, and may not work as expected.
Defaulting to "openssl-1.1.x".
Please manually install OpenSSL via `apt-get update -y && apt-get install -y openssl` ...
```

`node:22-bookworm-slim` 不包含 `openssl`，也没有可被 `ldconfig` 发现的 `libssl`/`libcrypto`。API、Worker 和迁移服务都使用 Prisma Client，运行时可能因为查询引擎找不到 OpenSSL 而启动失败。

## 复现

```bash
docker run --rm node:22-bookworm-slim \
  sh -c 'ldconfig -p | grep -E "libssl|libcrypto"; command -v openssl'
# 无输出
```

## 根因

Dockerfile 使用 `node:22-bookworm-slim`，但没有安装 Prisma 运行所需的 OpenSSL。构建阶段的警告容易被忽略，只有到运行阶段才会暴露为 Prisma 引擎加载失败。

## 修复

在 `build` 阶段安装 `openssl`。`api`、`worker` 和 `web` 都继承该阶段，因此三个运行镜像都能找到 OpenSSL：

```dockerfile
FROM node:22-bookworm-slim AS build

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/*
```

`worker` 阶段额外安装 `ffmpeg`（见 BUG-01）。

## 验证

- 在目标基础镜像内执行 `apt-get install -s --no-install-recommends openssl`，可解析到 `openssl 3.0.22`。
- 重新构建后 Prisma 不再输出 `failed to detect the libssl/openssl version` 警告。
- 容器内 `openssl version` 可正常输出版本。
- API 启动时 `ensureBootstrapAdmin` 的 Prisma 查询可以成功执行。
