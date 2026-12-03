import type { Metadata } from "next";
import { ProductListScreen } from "../../components/product/product-list-screen";

export const metadata: Metadata = {
  title: "我的商品 · EcoAgent"
};

export default function ProductsPage() {
  return <ProductListScreen />;
}
