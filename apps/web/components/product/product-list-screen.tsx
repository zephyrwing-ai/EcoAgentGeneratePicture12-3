"use client";

import { useEffect, useState } from "react";
import type { AuthSession, ProductList, ProductSummary } from "@eco/contracts";
import { loadSession } from "../../lib/auth-client";
import { createProduct, listProducts, ProductApiError } from "../../lib/product-api";
import styles from "./product.module.css";

const statusLabels: Record<ProductSummary["status"], string> = {
  draft: "资料未完成",
  ready: "可生成",
  archived: "已归档"
};

export function ProductListScreen() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [products, setProducts] = useState<ProductList["products"]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load(): Promise<void> {
      try {
        const current = await loadSession();
        if (current === null) {
          window.location.assign("/login?next=/products");
          return;
        }
        const result = await listProducts();
        if (active) {
          setSession(current);
          setProducts(result.products);
        }
      } catch (caught) {
        if (caught instanceof ProductApiError && caught.code === "AUTH_REQUIRED") {
          window.location.assign("/login?next=/products");
          return;
        }
        if (active) {
          setError(caught instanceof Error ? caught.message : "无法加载商品");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, []);

  async function create(): Promise<void> {
    if (session === null) {
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const product = await createProduct(session);
      window.location.assign(`/products/${product.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "无法创建商品");
      setCreating(false);
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.topbar}>
        <a className={styles.wordmark} href="/">
          <span>EA</span>
          EcoAgent
        </a>
        <nav className={styles.nav} aria-label="工作台导航">
          <a className={styles.navActive} href="/products">
            我的商品
          </a>
          <a href="/login">切换账号</a>
        </nav>
      </header>

      <section className={styles.hero}>
        <div>
          <p className={styles.eyebrow}>Product intake</p>
          <h1>我的商品</h1>
          <p className={styles.lede}>
            先建立可追溯的商品资料，再进入提示词与套图生成。商品只有具备名称、形态和合格正面照后才可生成。
          </p>
        </div>
        <button className={styles.primaryButton} type="button" onClick={() => void create()} disabled={creating}>
          {creating ? "正在创建…" : "新建商品"}
        </button>
      </section>

      {error !== null ? (
        <p className={styles.errorBanner} role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className={styles.loading}>正在读取商品…</p>
      ) : products.length === 0 ? (
        <section className={styles.empty}>
          <h2>还没有商品</h2>
          <p>从一张完整正面照开始，建立第一份可生成套图的商品资料。</p>
          <button className={styles.primaryButton} type="button" onClick={() => void create()}>
            新建第一个商品
          </button>
        </section>
      ) : (
        <section className={styles.productGrid} aria-label="商品列表">
          {products.map((product) => (
            <a className={styles.productCard} href={`/products/${product.id}`} key={product.id}>
              <div className={styles.thumb}>
                {product.thumbnailUrl === null ? (
                  <span>待上传正面照</span>
                ) : (
                  <img src={product.thumbnailUrl} alt={`${product.name || "未命名商品"}缩略图`} />
                )}
                <span className={styles.statusPill} data-status={product.status}>
                  {statusLabels[product.status]}
                </span>
              </div>
              <div className={styles.productCopy}>
                <h2>{product.name || "未命名商品"}</h2>
                <p>
                  {product.shape === "backpack"
                    ? "双肩包"
                    : product.shape === "tote"
                      ? "托特包"
                      : "通用保温包"}
                  {" · "}
                  {product.assetCount} 张参考图
                </p>
                <p className={styles.productMeta}>
                  {product.currentPriceMinor === null
                    ? "价格未填写"
                    : `${product.currency} ${(product.currentPriceMinor / 100).toFixed(2)}`}
                </p>
              </div>
            </a>
          ))}
        </section>
      )}
    </main>
  );
}
