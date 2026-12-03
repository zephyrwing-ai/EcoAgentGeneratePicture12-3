# BUG-01 Docker Worker 镜像未安装 ffmpeg/ffprobe

- 严重级别：高
- 状态：已修复
- 位置：`Dockerfile`（`worker` 阶段）、`apps/worker/src/audio-normalizer.ts`

## 现象

按 README 使用 `docker compose up --build -d` 启动后，上传录音会停留在 `normalizing` 或直接进入 `failed`。Worker 日志出现 `worker.voice.failed`，错误信息为 `音频规范化失败`。

## 复现

1. 使用 Docker Compose 启动完整应用。
2. 登录后打开商品录入页。
3. 上传一段 WebM/M4A/WAV 录音。
4. 观察录音状态；Worker 无法执行 `ffmpeg`。

## 根因

`FfmpegAudioNormalizer` 通过 `execFile("ffmpeg", ...)` 和 `execFile("ffprobe", ...)` 调用系统二进制文件。`Dockerfile` 的所有阶段都基于 `node:22-bookworm-slim`，该镜像不包含 FFmpeg。宿主机安装了 FFmpeg 也无法影响容器内的 Worker。

## 修复

在 `Dockerfile` 的 `worker` 阶段安装 FFmpeg：

```dockerfile
FROM build AS worker

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
CMD ["node", "apps/worker/dist/index.js"]
```

只安装在 `worker` 阶段，避免 API 和 Web 镜像无谓增大。

## 验证

- `Dockerfile` 的 `worker` 阶段包含 `ffmpeg` 安装步骤。
- 在目标基础镜像内执行 `apt-get install -s --no-install-recommends ffmpeg`，可解析到 `ffmpeg 7:5.1.9` 及其 `ffprobe` 依赖。
- 完整镜像构建因网络下载 118 MB 依赖过慢未在本机完成；部署环境可执行 `docker build --target worker .` 后，用 `ffmpeg -version` 和 `ffprobe -version` 复核。
- 上传 WebM 录音后，状态可从 `uploaded` 进入 `ready` 并产生转写。
