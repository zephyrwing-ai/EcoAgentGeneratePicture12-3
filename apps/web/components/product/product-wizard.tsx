"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  PRODUCT_FIELD_DEFINITIONS,
  PRODUCT_FIELD_DEFINITION_BY_KEY,
  PRODUCT_FACT_GROUPS,
  PRODUCT_GROUP_LABELS,
  type AuthSession,
  type ProductDetail,
  type ProductFactInput,
  type ProductFieldDefinition,
  type ProductFieldKey
} from "@eco/contracts";
import {
  getProduct,
  ProductApiError,
  saveProductFacts
} from "../../lib/product-api";
import { AssetUploader } from "./asset-uploader";
import { VoicePanel } from "./voice-panel";
import styles from "./product.module.css";

type Step = "photos" | "shape" | "facts" | "voice" | "review";

const steps: Array<{ key: Step; label: string; hint: string }> = [
  { key: "photos", label: "参考图", hint: "真实商品照片" },
  { key: "shape", label: "形态", hint: "选择套图模板" },
  { key: "facts", label: "资料", hint: "字段与确认状态" },
  { key: "voice", label: "语音", hint: "卖点与事实候选" },
  { key: "review", label: "检查", hint: "生成前确认" }
];

function valueToDraft(
  definition: ProductFieldDefinition,
  value: unknown
): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (Array.isArray(value)) {
    return value.join("、");
  }
  if (definition.type === "currency_minor" && typeof value === "number") {
    return (value / 100).toFixed(2);
  }
  return String(value);
}

function draftToValue(
  definition: ProductFieldDefinition,
  raw: string
): unknown {
  const value = raw.trim();
  if (value.length === 0) {
    return null;
  }
  if (definition.type === "number") {
    return Number(value);
  }
  if (definition.type === "integer") {
    return Number.parseInt(value, 10);
  }
  if (definition.type === "currency_minor") {
    return Math.round(Number(value) * 100);
  }
  if (definition.type === "multi_text") {
    return value
      .split(/[,，、\n]/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
  return value;
}

function initialDraft(product: ProductDetail): Record<string, string> {
  const facts = new Map(product.facts.map((fact) => [fact.fieldKey, fact]));

  return Object.fromEntries(
    PRODUCT_FIELD_DEFINITIONS.map((definition) => [
      definition.key,
      valueToDraft(definition, facts.get(definition.key)?.value ?? null)
    ])
  );
}

function initialConfirmed(product: ProductDetail): Set<ProductFieldKey> {
  return new Set(
    product.facts
      .filter((fact) => fact.confirmationStatus === "confirmed")
      .map((fact) => fact.fieldKey)
  );
}

function missingLabel(key: string): string {
  if (key === "frontAsset") {
    return "一张通过检查或已确认继续使用的正面照";
  }
  if (key === "name") {
    return "已确认的商品名称";
  }
  if (key === "shape") {
    return "已确认的商品形态";
  }
  return PRODUCT_FIELD_DEFINITION_BY_KEY[key as ProductFieldKey]?.label ?? key;
}

export function ProductWizard({
  initialProduct,
  session,
  productId
}: {
  initialProduct: ProductDetail;
  session: AuthSession;
  productId: string;
}) {
  const [product, setProduct] = useState(initialProduct);
  const [draft, setDraft] = useState(() => initialDraft(initialProduct));
  const [confirmed, setConfirmed] = useState(() => initialConfirmed(initialProduct));
  const [step, setStep] = useState<Step>("photos");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const factsByKey = useMemo(
    () => new Map(product.facts.map((fact) => [fact.fieldKey, fact])),
    [product.facts]
  );

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("step");
    if (requested !== null && steps.some((item) => item.key === requested)) {
      setStep(requested as Step);
    }
  }, []);

  const applyProduct = useCallback(
    (next: ProductDetail, resetDraft = false): void => {
      setProduct(next);
      if (resetDraft) {
        setDraft(initialDraft(next));
        setConfirmed(initialConfirmed(next));
        setDirty(false);
      }
    },
    []
  );

  const save = useCallback(
    async (revisionOverride?: number): Promise<void> => {
      if (saving) {
        return;
      }
      setSaving(true);
      setError(null);
      setConflict(false);

      const facts: ProductFactInput[] = [];
      for (const definition of PRODUCT_FIELD_DEFINITIONS) {
        const raw = draft[definition.key] ?? "";
        const existing = factsByKey.get(definition.key);
        if (raw.trim().length === 0 && existing === undefined) {
          continue;
        }
        const value = draftToValue(definition, raw);
        const isConfirmed = confirmed.has(definition.key) && value !== null;
        facts.push({
          fieldKey: definition.key,
          value,
          sourceType: existing?.sourceType ?? "user",
          sourceRef: existing?.sourceRef ?? null,
          confirmationStatus: isConfirmed ? "confirmed" : "candidate"
        });
      }

      try {
        const next = await saveProductFacts(
          product.id,
          revisionOverride ?? product.revision,
          facts,
          session.csrfToken
        );
        applyProduct(next);
        setDirty(false);
      } catch (caught) {
        if (caught instanceof ProductApiError && caught.code === "CONFLICT") {
          setConflict(true);
          setError("商品资料已在另一个页面更新。请加载最新版，或保留当前输入并覆盖保存。");
        } else if (
          caught instanceof ProductApiError &&
          caught.code === "AUTH_REQUIRED"
        ) {
          window.location.assign(`/login?next=/products/${productId}`);
        } else {
          setError(caught instanceof Error ? caught.message : "保存失败");
        }
      } finally {
        setSaving(false);
      }
    },
    [applyProduct, confirmed, draft, factsByKey, product.id, product.revision, productId, saving, session.csrfToken]
  );

  useEffect(() => {
    if (!dirty || saving || conflict || error !== null) {
      return;
    }
    const timer = window.setTimeout(() => {
      void save();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [conflict, dirty, error, save, saving]);

  function setField(key: ProductFieldKey, value: string): void {
    setDraft((current) => ({ ...current, [key]: value }));
    setConfirmed((current) => {
      const next = new Set(current);
      next.delete(key);
      return next;
    });
    setDirty(true);
  }

  function toggleConfirmed(key: ProductFieldKey): void {
    if ((draft[key] ?? "").trim().length === 0) {
      return;
    }
    setConfirmed((current) => {
      const next = new Set(current);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
    setDirty(true);
  }

  async function reloadLatest(): Promise<void> {
    setError(null);
    try {
      const latest = await getProduct(product.id);
      applyProduct(latest, true);
      setConflict(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法加载最新资料");
    }
  }

  async function overwriteLatest(): Promise<void> {
    try {
      const latest = await getProduct(product.id);
      await save(latest.revision);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法覆盖保存");
    }
  }

  const currentIndex = steps.findIndex((item) => item.key === step);

  function changeStep(next: Step): void {
    setStep(next);
    const url = new URL(window.location.href);
    url.searchParams.set("step", next);
    window.history.replaceState({}, "", url);
    if (dirty) {
      void save();
    }
  }

  return (
    <main className={styles.workspacePage}>
      <header className={styles.workspaceTopbar}>
        <a className={styles.wordmark} href="/products">
          <span>EA</span>
          EcoAgent
        </a>
        <div className={styles.workspaceTopActions}>
          <span className={styles.revision}>修订 {product.revision}</span>
          <a className={styles.textLink} href="/products">
            返回商品列表
          </a>
        </div>
      </header>

      <div className={styles.workspaceHeader}>
        <div>
          <p className={styles.eyebrow}>Product intake · SPEC-02</p>
          <h1>{product.name || "未命名商品"}</h1>
          <p className={styles.lede}>
            {product.readiness.ready
              ? "商品已具备生成条件。下一步的提示词与任务提交尚未接入。"
              : `还有 ${product.readiness.missing.length} 项资料需要完成。`}
          </p>
        </div>
        <div className={styles.headerSave}>
          <div className={styles.saveState} role="status" aria-live="polite">
            {saving ? "正在保存…" : dirty ? "有未保存修改" : "已保存"}
          </div>
          <button
            className={styles.secondaryButton}
            type="button"
            onClick={() => void save()}
            disabled={saving}
          >
            保存资料
          </button>
        </div>
      </div>

      <nav className={styles.stepper} aria-label="商品录入步骤">
        {steps.map((item, index) => (
          <button
            key={item.key}
            type="button"
            className={styles.stepButton}
            data-active={item.key === step}
            data-complete={index < currentIndex}
            onClick={() => changeStep(item.key)}
          >
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{item.label}</strong>
            <small>{item.hint}</small>
          </button>
        ))}
      </nav>

      {error !== null ? (
        <div className={styles.errorBanner} role="alert">
          <span>{error}</span>
          {conflict ? (
            <span className={styles.conflictActions}>
              <button className={styles.textButton} type="button" onClick={() => void reloadLatest()}>
                加载最新版
              </button>
              <button className={styles.textButton} type="button" onClick={() => void overwriteLatest()}>
                覆盖保存
              </button>
            </span>
          ) : null}
        </div>
      ) : null}

      {step === "photos" ? (
        <AssetUploader
          product={product}
          session={session}
          onUpdated={(next) => applyProduct(next, true)}
        />
      ) : null}

      {step === "shape" ? (
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.eyebrow}>Shape & template</p>
              <h2>确认商品形态</h2>
              <p>形态决定四槽位任务。通用保温包适用于暂未归类的商品。</p>
            </div>
          </div>
          <div className={styles.shapeGrid}>
            {([
              ["backpack", "双肩包", "背负、通勤和户外场景"],
              ["tote", "托特包", "手提、午餐和日常通勤"],
              ["generic", "通用保温包", "暂未归类或混合形态"]
            ] as const).map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                className={styles.shapeCard}
                data-selected={(draft.shape ?? "generic") === value}
                onClick={() => {
                  setField("shape", value);
                  setConfirmed((current) => new Set(current).add("shape"));
                  setDirty(true);
                }}
              >
                <strong>{label}</strong>
                <span>{hint}</span>
              </button>
            ))}
          </div>
          <label className={styles.field}>
            <span>商品名称</span>
            <input
              value={draft.name ?? ""}
              onChange={(event) => setField("name", event.target.value)}
              placeholder="例如：12L 冬日通勤保温双肩包"
              maxLength={120}
            />
          </label>
          <label className={styles.confirmLine}>
            <input
              type="checkbox"
              checked={confirmed.has("name")}
              onChange={() => toggleConfirmed("name")}
            />
            我已确认以上名称
          </label>
          <label className={styles.confirmLine}>
            <input
              type="checkbox"
              checked={confirmed.has("shape")}
              onChange={() => toggleConfirmed("shape")}
            />
            我已确认以上形态
          </label>
        </section>
      ) : null}

      {step === "facts" ? (
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.eyebrow}>Confirmed facts</p>
              <h2>商品资料</h2>
              <p>数值性能和价格按结构化字段保存。关键字段确认后才会进入生成快照。</p>
            </div>
          </div>
          <div className={styles.factGroups}>
            {PRODUCT_FACT_GROUPS.map((group) => {
              const fields = PRODUCT_FIELD_DEFINITIONS.filter(
                (definition) => definition.group === group
              );
              return (
                <section className={styles.factGroup} key={group}>
                  <h3>{PRODUCT_GROUP_LABELS[group]}</h3>
                  <div className={styles.factGrid}>
                    {fields.map((definition) => {
                      const fact = factsByKey.get(definition.key);
                      return (
                        <div className={styles.factField} key={definition.key}>
                          <label className={styles.field}>
                            <span>
                              {definition.label}
                              {definition.unit === undefined ? "" : `（${definition.unit}）`}
                            </span>
                            <FieldInput
                              definition={definition}
                              value={draft[definition.key] ?? ""}
                              product={product}
                              onChange={(value) => setField(definition.key, value)}
                            />
                          </label>
                          <div className={styles.factFooter}>
                            <label className={styles.confirmLine}>
                              <input
                                type="checkbox"
                                checked={confirmed.has(definition.key)}
                                onChange={() => toggleConfirmed(definition.key)}
                                disabled={(draft[definition.key] ?? "").trim().length === 0}
                              />
                              已确认
                            </label>
                            <span className={styles.factSource}>
                              {fact === undefined
                                ? "未填写"
                                : `${sourceLabel(fact.sourceType)} · ${
                                    fact.confirmationStatus === "confirmed" ? "已确认" : "候选"
                                  }`}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </section>
      ) : null}

      {step === "voice" ? (
        <VoicePanel
          product={product}
          session={session}
          onProductUpdated={(next) => applyProduct(next, true)}
        />
      ) : null}

      {step === "review" ? (
        <section className={styles.panel}>
          <div className={styles.panelHeading}>
            <div>
              <p className={styles.eyebrow}>Readiness</p>
              <h2>生成前检查</h2>
              <p>商品资料会在生成任务创建时冻结为快照。后续修改只影响新任务。</p>
            </div>
            <span className={styles.readinessPill} data-ready={product.readiness.ready}>
              {product.readiness.ready ? "可以生成" : "资料未完成"}
            </span>
          </div>

          {product.readiness.missing.length > 0 ? (
            <div className={styles.missingList}>
              <h3>还需要完成</h3>
              <ul>
                {product.readiness.missing.map((key) => (
                  <li key={key}>{missingLabel(key)}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className={styles.successPanel}>
              <strong>商品已经具备生成条件</strong>
              <p>名称、形态和正面照检查已通过。生成任务与提示词流程属于后续切片。</p>
            </div>
          )}

          <div className={styles.reviewGrid}>
            <ReviewItem label="参考图" value={`${product.assets.filter((asset) => asset.kind === "original").length} 张`} />
            <ReviewItem label="已确认资料" value={`${confirmed.size} 项`} />
            <ReviewItem label="价格" value={product.currentPriceMinor === null ? "未填写" : `${product.currency} ${(product.currentPriceMinor / 100).toFixed(2)}`} />
            <ReviewItem label="生成形态" value={product.shape} />
          </div>

          <button className={styles.primaryButton} type="button" onClick={() => void save()}>
            保存并完成资料
          </button>
        </section>
      ) : null}

      <footer className={styles.workspaceFooter}>
        <span>SPEC-02 商品录入</span>
        <span>商品 {product.id}</span>
      </footer>
    </main>
  );
}

function FieldInput({
  definition,
  value,
  product,
  onChange
}: {
  definition: ProductFieldDefinition;
  value: string;
  product: ProductDetail;
  onChange: (value: string) => void;
}) {
  if (definition.type === "textarea") {
    return (
      <textarea
        rows={3}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={definition.placeholder}
      />
    );
  }

  if (definition.type === "select") {
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">未填写</option>
        {definition.options?.map((option) => (
          <option value={option.value} key={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  if (definition.type === "asset") {
    const logoAssets = product.assets.filter(
      (asset) => asset.kind === "original" && asset.purpose === "logo"
    );
    return (
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">未选择</option>
        {logoAssets.map((asset) => (
          <option value={asset.id} key={asset.id}>
            Logo 素材 {asset.id.slice(0, 8)}
          </option>
        ))}
      </select>
    );
  }

  return (
    <input
      type={definition.type === "number" || definition.type === "integer" || definition.type === "currency_minor" ? "number" : "text"}
      inputMode={definition.type === "number" || definition.type === "integer" || definition.type === "currency_minor" ? "decimal" : undefined}
      step={definition.type === "integer" ? "1" : "any"}
      min={definition.min}
      max={definition.max}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={definition.placeholder}
    />
  );
}

function sourceLabel(source: string): string {
  return (
    {
      user: "手动填写",
      photo: "照片识别",
      voice: "语音提取",
      template: "模板",
      admin: "管理员"
    }[source] ?? source
  );
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
