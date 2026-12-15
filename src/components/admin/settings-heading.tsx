import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export function SettingsHeading({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mb-6 border-b border-border pb-6 sm:mb-8 sm:pb-8">
    <Link href="/admin" prefetch={false}
      className="group mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-primary hover:underline">
      <ArrowLeft size={17} aria-hidden className="motion-safe:transition-transform motion-safe:group-hover:-translate-x-1" />
      Управление сайтом
    </Link>
    <h1 className="shop-title">{title}</h1>
    <p className="mt-3 max-w-2xl text-pretty leading-relaxed text-muted-foreground">{children}</p>
  </div>;
}
