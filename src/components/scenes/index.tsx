"use client";

import Image from "next/image";
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { CAPACITY_G, CAPACITY_CM3 } from "@/lib/format";

const Truck = lazy(() => import("./truck"));

class SceneBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

export function LoadingScene({ children, weightG = 0, volumeCm3 = 0 }: {
  children: ReactNode;
  weightG?: number;
  volumeCm3?: number;
}) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const media = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
    function check() {
      const supported = media.matches && navigator.hardwareConcurrency >= 4
        && document.createElement("canvas").getContext("webgl2");
      if (supported) supported.getExtension("WEBGL_lose_context")?.loseContext();
      setEnabled(Boolean(supported));
    }
    check();
    media.addEventListener("change", check);
    return () => media.removeEventListener("change", check);
  }, []);

  const load = Math.max(weightG / CAPACITY_G, volumeCm3 / CAPACITY_CM3);
  const count = Math.min(16, Math.ceil(16 * load));
  const preview = [0, 1, 4, 8, 12, 16].find(n => n >= count);
  return <>
    <div role="img" aria-label={`Погрузка в синий грузовик. Загрузка по большему из двух показателей около ${Math.round(100 * load)} %`}
      className="relative mx-auto aspect-[2/1] w-full max-w-[490px]">
      <Image unoptimized fill alt="" src={`/models/loading-${preview}.webp`} />
      {enabled && <SceneBoundary><Suspense fallback={null}>
        <Truck count={count} />
      </Suspense></SceneBoundary>}
    </div>
    {children}
  </>;
}
