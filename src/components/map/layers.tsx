import { memo, useEffect, useRef } from "react";
import data from "../../../public/geo/sakha.json";
import { latitude, north, type view } from "./geometry";

const palette = {
  sea: "#c9e5f8", land: "#f4f6f8", boundary: "#aebfce", sakha: "#e1ede9",
  border: "#72a29f", water: "#82c6ed", tributaries: "#a2d3f2", line: "#175ecd",
};
const keys = ["land", "sakha", "tributaries", "water"] as const;
const paths = keys.map(key => data[key].map(line =>
  "M" + line.map(([x, y]) => x + "," + -Number(north(y).toFixed(3))).join(" ")).join(" "));

type Props = { camera: ReturnType<typeof view>; line: number[][] };

export const Layers = memo(function Layers({ camera, line }: Props) {
  const { centerX, centerY, unit, width, height } = camera;
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = el.current;
    if (!node || !line.length || !matchMedia("(min-width: 900px)").matches || navigator.hardwareConcurrency < 4) return;
    let stopped = false;
    let cleanup: (() => void) | undefined;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      const context = document.createElement("canvas").getContext("webgl2");
      if (!context) return;
      context.getExtension("WEBGL_lose_context")?.loseContext();
      import("./renderer").then(({ draw }) => {
        if (!stopped) cleanup = draw(node, [centerX, latitude(centerY)], unit, data, line, palette);
      }).catch(() => { node.hidden = true; });
    });
    observer.observe(node);
    return () => { stopped = true; observer.disconnect(); cleanup?.(); };
  }, [centerX, centerY, unit, line, width, height]);

  return <div className="pointer-events-none absolute inset-0" aria-hidden>
    <svg width="100%" height="100%" style={{ backgroundColor: palette.sea }}>
      <g transform={`translate(${width / 2} ${height / 2}) scale(${unit}) translate(${-centerX} ${centerY})`}>
        {keys.map((k, i) => <path key={k} d={paths[i]} fill={i < 2 ? palette[k] : "none"}
          stroke={i === 0 ? palette.boundary : i === 1 ? palette.border : palette[k]}
          strokeWidth={[.8, 1.35, .95, 1.8][i] / unit} strokeLinejoin="round" />)}
      </g>
      <polyline points={line.map(([x, y]) => {
        const p = camera.pixel(x, y);
        return p.left + "," + p.top;
      }).join(" ")} fill="none" stroke={palette.line} strokeWidth="3" strokeLinecap="round" strokeDasharray="6 6" />
    </svg>
    <div ref={el} style={{ opacity: 0, position: "absolute", inset: 0 }} />
  </div>;
});
