import { Desk } from "@/components/dispatcher/desk";
import { redirect } from "next/navigation";
import { isStaff } from "@/server/access";

export const metadata = { title: "Кабинет диспетчера | COB", robots: { index: false } };

export default async function DispatcherPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  if (!await isStaff()) redirect("/dispatcher/login");
  const routes = (await searchParams).tab === "directions";
  return <Desk key={String(routes)} initialRoutes={routes} />;
}
