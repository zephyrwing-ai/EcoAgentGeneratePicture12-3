"use client";

import { useId, useState } from "react";
import type {
  AuthSession,
  ProductAssetPurpose,
  ProductDetail
} from "@eco/contracts";
import {
  deleteProductAsset,
  updateProductAsset,
  uploadProductAsset
} from "../../lib/product-api";
import styles from "./product.module.css";

const purposeLabels: Record<ProductAssetPurpose, string> = {
  front: "正面照",
  side: "侧面",
  back: "背面",
  interior: "内部",
  material: "材质",
  zipper: "拉链",
  strap: "肩带",
  logo: "Logo",
  lifestyle: "使用场景",
  detail: "细节"
};

const issueLabels: Record<string, string> = {
  too_small: "图片尺寸过小",
  blur: "图片模糊",
  underexposed: "曝光不足",
  overexposed: "曝光过度",
  low_contrast: "对比度偏低",
  subject_edge: "主体可能贴近边缘",
  busy_background: "背景较杂乱"
};

export function AssetUploader({
  product,
  session,
  onUpdated
}: {
  product: ProductDetail;
  session: AuthSession;
  onUpdated: (product: ProductDetail) => void;
}) {
  const inputId = useId();
  const [purpose, setPurpose] = useState<ProductAssetPurpose>("front");
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const originals = product.assets.filter((asset) => asset.kind === "original");

  async function choose(file: File | undefined): Promise<void> {
    if (file === undefined) {
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setUploading(true);
    setError(null);

    try {
      const updated = await uploadProductAsset(
        product.id,
        file,
        purpose,
        session.csrfToken
      );
      onUpdated(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "照片上传失败");
    } finally {
      setUploading(false);
      URL.revokeObjectURL(objectUrl);
      setPreview(null);
    }
  }

  async function updatePurpose(
    assetId: string,
    nextPurpose: ProductAssetPurpose
  ): Promise<void> {
    setError(null);
    try {
      const updated = await updateProductAsset(
        product.id,
        assetId,
        { purpose: nextPurpose },
        session.csrfToken
      );
      onUpdated(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法修改照片用途");
    }
  }

  async function accept(assetId: string): Promise<void> {
    setError(null);
    try {
      const updated = await updateProductAsset(
        product.id,
        assetId,
        { acceptedForUse: true },
        session.csrfToken
      );
      onUpdated(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法确认照片");
    }
  }

  async function remove(assetId: string): Promise<void> {
    setError(null);
    try {
      const updated = await deleteProductAsset(
        product.id,
        assetId,
        session.csrfToken
      );
      onUpdated(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法删除照片");
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeading}>
        <div>
          <p className={styles.eyebrow}>Reference photos</p>
          <h2>参考图与质量反馈</h2>
          <p>正面照必填。照片只用于商品主体和细节，系统不会覆盖原始文件。</p>
        </div>
        <span className={styles.counter}>{originals.length}/12</span>
      </div>

      <div className={styles.uploadRow}>
        <label className={styles.field}>
          <span>上传用途</span>
          <select
            value={purpose}
            onChange={(event) =>
              setPurpose(event.target.value as ProductAssetPurpose)
            }
          >
            {Object.entries(purposeLabels).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <input
          id={inputId}
          className={styles.srOnly}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture="environment"
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <label className={styles.primaryButton} htmlFor={inputId}>
          {uploading ? "正在处理…" : "拍照或选择照片"}
        </label>
      </div>

      {preview !== null ? (
        <div className={styles.uploadPreview}>
          <img src={preview} alt="待上传照片预览" />
          <span>正在校验格式、尺寸、清晰度和曝光…</span>
        </div>
      ) : null}

      {error !== null ? (
        <p className={styles.errorBanner} role="alert">
          {error}
        </p>
      ) : null}

      {originals.length === 0 ? (
        <p className={styles.muted}>还没有参考图。先上传一张完整正面照。</p>
      ) : (
        <div className={styles.assetGrid}>
          {originals.map((asset) => {
            const needsConfirmation =
              asset.qualityStatus === "retake_suggested" &&
              !asset.acceptedForUse;
            const canUse =
              asset.qualityStatus === "passed" || asset.acceptedForUse;

            return (
              <article className={styles.assetCard} key={asset.id}>
                <div className={styles.assetImage}>
                  <img src={asset.thumbnailUrl ?? asset.contentUrl} alt={`${purposeLabels[asset.purpose]}预览`} />
                  <span data-quality={asset.qualityStatus}>
                    {asset.qualityStatus === "passed"
                      ? "通过"
                      : asset.qualityStatus === "retake_suggested"
                        ? "建议补拍"
                        : "必须替换"}
                  </span>
                </div>
                <div className={styles.assetBody}>
                  <label className={styles.compactField}>
                    <span>用途</span>
                    <select
                      value={asset.purpose}
                      onChange={(event) =>
                        void updatePurpose(
                          asset.id,
                          event.target.value as ProductAssetPurpose
                        )
                      }
                    >
                      {Object.entries(purposeLabels).map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {asset.qualityIssues.length > 0 ? (
                    <ul className={styles.issues}>
                      {asset.qualityIssues.map((issue) => (
                        <li key={issue}>{issueLabels[issue] ?? issue}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className={styles.muted}>格式、尺寸与基础质量检查通过。</p>
                  )}

                  <div className={styles.assetActions}>
                    {needsConfirmation ? (
                      <button
                        className={styles.textButton}
                        type="button"
                        onClick={() => void accept(asset.id)}
                      >
                        确认继续使用
                      </button>
                    ) : null}
                    {asset.qualityStatus === "replace_required" ? (
                      <span className={styles.dangerText}>请重新拍摄后替换</span>
                    ) : null}
                    {canUse && asset.purpose === "front" ? (
                      <span className={styles.successText}>可支持商品就绪</span>
                    ) : null}
                    <button
                      className={styles.textButtonDanger}
                      type="button"
                      onClick={() => void remove(asset.id)}
                    >
                      删除
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
