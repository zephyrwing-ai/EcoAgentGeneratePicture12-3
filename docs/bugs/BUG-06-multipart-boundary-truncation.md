# BUG-06 文件内容包含 multipart 边界时上传内容被截断

- 严重级别：中
- 状态：已修复
- 位置：`apps/api/src/multipart.ts`（`parseMultipart`）

## 现象

上传的图片或音频二进制内容中如果恰好包含 `--<boundary>` 字节序列，解析器会把它当成下一个分段边界，导致文件内容被截断，甚至直接报“multipart 头部无效”。

## 复现

使用 boundary `X-BOUNDARY` 构造 multipart 请求，文件内容为 `hello --X-BOUNDARY world`。解析器在文件内容内部找到 `--X-BOUNDARY`，随后把剩余内容当成新分段头部解析并失败。

## 根因

RFC 7578 multipart 的分段边界前必须有一个 CRLF。原实现直接搜索 `--<boundary>`，没有要求前置 CRLF，因此文件内容中的同类字节会被误判为边界。

## 修复

- 后续边界统一搜索 `\r\n--<boundary>`；
- 第一个边界只接受位于请求体开头，或位于前置 CRLF 之后；
- 文件内容取到真实边界前的 CRLF 为止，不再依赖 `trimTrailingCrlf`。

## 验证

- `apps/api/test/multipart.test.ts` 覆盖普通文本字段、文件内容包含 `--boundary`、超过大小上限和结束边界。
- 包含边界字样的文件上传后，`file.data` 与原始内容完全一致。
