import { Header } from "@/components/header";
import { getViewerRole } from "@/auth";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "COB",
  title: "COB · Доставка в северные улусы",
  description: "Доставка продуктов и личных грузов из Якутска в северные улусы. Выберите направление и проверьте стоимость и дату отправления до оформления заявки.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const role = await getViewerRole();
  return <html lang="ru"><body><Header role={role} />{children}</body></html>;
}
