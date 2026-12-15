import { Store } from "@/components/shop/store";

export const metadata = { title: "Расписание | COB" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <Store page="schedule" />;
}
