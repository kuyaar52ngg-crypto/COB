import type { Metadata } from "next";
import { getViewerRole } from "@/auth";
import { Tracker } from "@/components/tracking";

export const metadata: Metadata = {
  title: "Отследить груз · COB",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default async function TrackPage() {
  const customer = (await getViewerRole()) === "customer";
  return <main className="shop-width py-8 sm:py-14">
    <Tracker customer={customer} />
  </main>;
}
