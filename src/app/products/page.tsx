import { Store } from "@/components/shop/store";

export const metadata = { title: "Продукты | COB" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <Store page="products" />;
}
