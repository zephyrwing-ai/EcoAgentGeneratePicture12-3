# BUG-02 登录页 `next` 参数可被用于开放重定向

- 严重级别：高
- 状态：已修复
- 位置：`apps/web/app/login/page.tsx`、`apps/web/app/login/login-form.tsx`、`apps/web/lib/safe-next.ts`

## 现象

访问 `/login?next=https://example.com` 并成功登录后，浏览器会跳转到外部站点。`next` 参数也会接受 `//example.com` 或 `/\example.com` 这类协议相对地址，以及 `javascript:` 等非 HTTP 协议。

## 复现

1. 打开 `/login?next=https://example.com`。
2. 输入有效账号密码并登录。
3. 登录成功后页面跳转到 `https://example.com`。

## 根因

登录表单直接执行 `window.location.assign(next)`，服务端页面没有校验 `next` 是否为本站绝对路径。攻击者可以构造登录链接，把用户在登录后引到钓鱼站点，或利用浏览器对 `javascript:` 的处理方式执行脚本。

## 修复

新增 `apps/web/lib/safe-next.ts`，只接受以单个 `/` 开头的站内路径，拒绝：

- 不以 `/` 开头的相对地址或绝对 URL；
- `//host` 协议相对地址；
- 包含反斜杠、控制字符或超长（超过 2048 字符）的路径；
- `javascript:` 等非 HTTP 协议。

合法路径通过 `new URL(candidate, "https://local.invalid")` 解析并确认 origin 不变，然后返回 `pathname + search + hash`。非法输入统一回退到首页 `/`。

登录页和登录表单都使用该函数，登录成功后及已登录访问登录页时都只跳转到站内地址。

## 验证

- `apps/web/lib/safe-next.test.ts` 覆盖正常路径、外部 URL、协议相对地址、反斜杠、控制字符、超长路径和 `javascript:`。
- 使用 `next=https://example.com` 登录后跳转到 `/`。
