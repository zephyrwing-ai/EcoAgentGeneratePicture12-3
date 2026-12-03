# BUG-03 畸形 Cookie 触发 URIError，受保护请求返回 500

- 严重级别：中
- 状态：已修复
- 位置：`apps/api/src/auth.ts`（`parseCookies`）

## 现象

客户端携带非法百分号编码的 Cookie（例如 `eco_session=%E0%A4%A`）访问任意受保护接口时，接口返回 500，而不是按未登录处理返回 401。

## 复现

```bash
curl -i http://127.0.0.1:3001/api/auth/session \
  -H 'Cookie: eco_session=%E0%A4%A'
```

响应为 `INTERNAL_ERROR`。该 Cookie 会持续随浏览器请求发送，导致该客户端所有请求都失败。

## 根因

`parseCookies` 直接调用 `decodeURIComponent(value)`，非法编码会抛出 `URIError`。该异常不是 `AuthProblem`，最终进入全局 500 处理分支。

## 修复

解码失败时回退到原始值，让后续会话查询自然失败并返回 `AUTH_REQUIRED`：

```ts
let decoded = value;
try {
  decoded = decodeURIComponent(value);
} catch {
  decoded = value;
}
cookies.set(name, decoded);
```

## 验证

- `apps/api/test/auth.test.ts` 验证畸形 Cookie 不再抛异常，并返回原始值。
- 使用上述 curl 请求应得到 401，而不是 500。
