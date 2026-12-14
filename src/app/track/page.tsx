import type { Metadata } from "next";
import { Tracker } from "@/components/tracking";

export const metadata: Metadata = {
  title: "Отследить груз · Северный рейс",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function TrackPage() {
  return <main className="shop-width py-9 sm:py-12">
    <h1 className="shop-title">Отследить груз</h1>
    <Tracker />
  </main>;
}
