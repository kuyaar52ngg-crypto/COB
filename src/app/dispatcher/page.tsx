import { Desk } from "@/components/dispatcher/desk";
import { redirect } from "next/navigation";
import { isDispatcher } from "@/server/access";

export default async function DispatcherPage() {
  if (!await isDispatcher()) redirect("/dispatcher/login");
  return <Desk />;
}
