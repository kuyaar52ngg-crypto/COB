import { memo, useEffect, useRef } from "react";
import { latitude, type view } from "./geometry";

const palette = {
  sea: "#c9e5f8", land: "#f4f6f8", boundary: "#aebfce", sakha: "#e1ede9",
  border: "#72a29f", water: "#82c6ed", tributaries: "#a2d3f2", line: "#175ecd",
};
const keys = ["land", "sakha", "tributaries", "water"] as const;
const widths = [.8, 1.35, .95, 1.8];
const emptyLine: number[][] = [];
type Geo = Record<string, number[][][]>;

let resources: Promise<{ draw: typeof import("./renderer").draw; data: Geo }> | undefined;

function loadRenderer() {
  return resources ??= Promise.all([
    import("./renderer"),
    fetch("/geo/sakha.json").then(response => {
      if (!response.ok) throw new Error("Не удалось загрузить подробную карту.");
      return response.json() as Promise<Geo>;
    }),
  ]).then(([{ draw }, data]) => ({ draw, data })).catch(error => {
    resources = undefined;
    throw error;
  });
}

function afterInteraction(task: () => void) {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout: 1800 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 250);
  return () => window.clearTimeout(id);
}

type Props = { camera: ReturnType<typeof view>; line?: number[][]; enhance?: boolean };

export const Layers = memo(function Layers({ camera, line = emptyLine, enhance = false }: Props) {
  const { centerX, centerY, unit, width, height } = camera;
  const gl = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = gl.current;
    if (!node || !enhance || !line.length || !matchMedia("(min-width: 900px)").matches
      || (navigator.hardwareConcurrency ?? 2) < 4 || matchMedia("(prefers-reduced-data: reduce)").matches) return;
    let stopped = false;
    let cleanup: (() => void) | undefined;
    const cancel = afterInteraction(() => {
      const context = document.createElement("canvas").getContext("webgl2");
      if (!context) return;
      context.getExtension("WEBGL_lose_context")?.loseContext();
      void loadRenderer().then(({ draw, data }) => {
        if (!stopped) cleanup = draw(node, [centerX, latitude(centerY)], unit, data, line, palette);
      }).catch(() => { if (!stopped) node.style.opacity = "0"; });
    });
    return () => { stopped = true; cancel(); cleanup?.(); };
  }, [enhance, centerX, centerY, unit, line, width, height]);

  return <div className="pointer-events-none absolute inset-0" aria-hidden>
    <svg width="100%" height="100%" style={{ backgroundColor: palette.sea }}>
      <g transform={`translate(${width / 2} ${height / 2}) scale(${unit}) translate(${-centerX} ${centerY})`}>
        {keys.map((k, i) => <use key={k} href={"/geo/sakha-schematic.svg#" + k}
          fill={i < 2 ? palette[k] : "none"} stroke={i === 0 ? palette.boundary : i === 1 ? palette.border : palette[k]}
          strokeWidth={widths[i] / unit} strokeLinejoin="round" />)}
      </g>
      <polyline points={line.map(([x, y]) => {
        const p = camera.pixel(x, y);
        // V8 в Node и Chromium немного различается на тригонометрии.
        return p.left.toFixed(2) + "," + p.top.toFixed(2);
      }).join(" ")} fill="none" stroke={palette.line} strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
    </svg>
    {enhance && line.length > 0 && <div ref={gl} className="absolute inset-0 opacity-0" />}
  </div>;
});
