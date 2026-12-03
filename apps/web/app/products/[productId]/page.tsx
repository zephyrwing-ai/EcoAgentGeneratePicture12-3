import type { Metadata } from "next";
import { ProductWizardScreen } from "../../../components/product/product-wizard-screen";

export const metadata: Metadata = {
  title: "商品录入 · EcoAgent"
};

type ProductPageProps = {
  params: Promise<{ productId: string }>;
};

export default async function ProductPage({ params }: ProductPageProps) {
  const { productId } = await params;
  return <ProductWizardScreen productId={productId} />;
}
