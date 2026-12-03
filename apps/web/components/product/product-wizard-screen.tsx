"use client";

import { useEffect, useState } from "react";
import type { AuthSession, ProductDetail } from "@eco/contracts";
import { loadSession } from "../../lib/auth-client";
import { getProduct, ProductApiError } from "../../lib/product-api";
import { ProductWizard } from "./product-wizard";
import styles from "./product.module.css";

export function ProductWizardScreen({ productId }: { productId: string }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load(): Promise<void> {
      try {
        const current = await loadSession();
        if (current === null) {
          window.location.assign(
            `/login?next=/products/${encodeURIComponent(productId)}`
          );
          return;
        }
        const detail = await getProduct(productId);
        if (active) {
          setSession(current);
          setProduct(detail);
        }
      } catch (caught) {
        if (caught instanceof ProductApiError) {
          if (caught.code === "FORBIDDEN") {
            window.location.assign("/products");
            return;
          }
          if (caught.code === "AUTH_REQUIRED") {
            window.location.assign(
              `/login?next=/products/${encodeURIComponent(productId)}`
            );
            return;
          }
        }
        if (active) {
          setError(caught instanceof Error ? caught.message : "无法读取商品");
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [productId]);

  if (error !== null) {
    return (
      <main className={styles.page}>
        <section className={styles.empty}>
          <h1>无法打开商品</h1>
          <p>{error}</p>
          <a className={styles.secondaryButton} href="/products">
            返回我的商品
          </a>
        </section>
      </main>
    );
  }

  if (session === null || product === null) {
    return (
      <main className={styles.page}>
        <p className={styles.loading}>正在读取商品资料…</p>
      </main>
    );
  }

  return (
    <ProductWizard
      initialProduct={product}
      session={session}
      productId={productId}
    />
  );
}
