# BUG-04 空白数字输入被解析为 0 并写入商品事实

- 严重级别：中
- 状态：已修复
- 位置：`packages/core/src/product/facts.ts`（`optionalNumber`）

## 现象

商品表单或语音抽取提交只包含空格的数字字段（如容量 `"   "`）时，系统把它保存为 `0`，而不是按空值处理。用户会看到“容量 0 L”这样的错误事实。

## 复现

```ts
normalizeFactValue(
  PRODUCT_FIELD_DEFINITION_BY_KEY.capacityLiters,
  "   "
);
// 修复前返回 0，期望返回 null
```

## 根因

`optionalNumber` 只判断 `value === ""`，随后执行 `Number(value.trim())`。JavaScript 中 `Number("   ")` 等于 `0`，因此空白字符串被当成合法数字。

## 修复

在字符串分支先去除首尾空白；去空白后为空则返回 `null`：

```ts
if (value === null || value === undefined) {
  return null;
}
if (typeof value === "string" && value.trim() === "") {
  return null;
}
```

## 验证

- `packages/core/test/product-facts.test.ts` 覆盖空白字符串返回 `null`，以及 `" 12 "` 正常返回 `12`。
- 商品事实保存不再把空白数字写成 0。
