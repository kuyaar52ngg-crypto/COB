import { Header } from "@/components/header";
import { auth } from "@/auth";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Северный рейс",
  description: "Учебный сервис доставки продуктов и грузов из Якутска в северные улусы.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="ru"><body><Header role={(await auth())?.user?.role} />{children}</body></html>;
}
