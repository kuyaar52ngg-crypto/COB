import { Header } from "@/components/header";
import { getViewerRole } from "@/auth";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Северный рейс",
  description: "Учебный сервис доставки продуктов и грузов из Якутска в северные улусы.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const role = await getViewerRole();
  return <html lang="ru"><body><Header role={role} />{children}</body></html>;
}
