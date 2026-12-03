# BUG-05 清空已确认价格后商品核心价格仍保留旧值

- 严重级别：中
- 状态：已修复
- 位置：`packages/core/src/product/facts.ts`（`syncCoreFromFacts`）、`packages/core/src/product/service.ts`

## 现象

用户先保存并确认售价，再通过事实接口把售价改为空（`value: null`、`confirmationStatus: "confirmed"`）。商品详情和商品列表仍然显示旧价格，生成快照也可能继续使用旧价格。

## 复现

1. 保存事实 `{ fieldKey: "currentPriceMinor", value: 12900, confirmationStatus: "confirmed" }`。
2. 再次保存 `{ fieldKey: "currentPriceMinor", value: null, confirmationStatus: "confirmed" }`。
3. 读取商品详情，`currentPriceMinor` 仍为 `12900`。

核心逻辑验证：

```ts
syncCoreFromFacts([
  {
    fieldKey: "currentPriceMinor",
    value: null,
    confirmationStatus: "confirmed",
    ...
  }
]);
// 修复前返回 {}，期望返回 { currentPriceMinor: null }
```

## 根因

`syncCoreFromFacts` 只在 `typeof value === "number"` 时写入同步结果。无法区分“本次没有提交该字段”和“本次确认把该字段清空”，因此 `null` 被当成不更新，数据库中的旧值被保留。

## 修复

对支持 `null` 的核心价格字段，只要本次提交了已确认事实，就同步空值：

```ts
const price = confirmedFact("currentPriceMinor");
if (price !== undefined) {
  sync.currentPriceMinor =
    typeof price.value === "number" ? price.value : null;
}
```

`originalPriceMinor` 同样处理。名称、形态等必填字段仍保持原有校验，不会被清空。

## 验证

- `packages/core/test/product-facts.test.ts` 覆盖已确认 `null` 价格会清空核心字段，以及候选状态不会改动核心字段。
