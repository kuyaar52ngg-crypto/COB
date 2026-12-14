import { redirect } from "next/navigation";
import { getViewerRole } from "@/auth";
import { isStaff } from "@/server/access";
import { StaffAssistant } from "@/components/staff/assistant";

export const metadata = { title: "Помощник смены | Северный рейс", robots: { index: false, follow: false } };

export default async function StaffAssistantPage() {
  if (!await isStaff()) redirect("/login");
  return <StaffAssistant admin={(await getViewerRole()) === "admin"} />;
}
