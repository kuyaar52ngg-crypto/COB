import { memo, useEffect, useRef } from "react";
import { latitude, north, type view } from "./geometry";

const palette = {
  sea: "#dbdde1", land: "#e8e9ec", boundary: "#bfc3c8", sakha: "#373a40",
  border: "#2e3034", water: "#8e939a", tributaries: "#74777e",
  line: "#91b7ff", casing: "#173878", graticule: "#80858c",
};
const keys = ["land", "sakha", "tributaries", "water"] as const;
const widths = [.6, 1, .6, 1.25];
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
  const path = useRef<SVGPolylineElement>(null);
  const endpoint = line.at(-1)?.join(",");
  const previous = useRef(endpoint);
  const showDetails = enhance && !!line.length;

  // Keep the interactive route above both renderers. Only a changed destination
  // draws the route again: neither hydration, zoom nor a GL upgrade restarts it.
  useEffect(() => {
    if (previous.current === endpoint) return;
    previous.current = endpoint;
    if (!path.current?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = path.current.animate(
      [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
      { duration: 360, easing: "cubic-bezier(.3, .75, .35, 1)" },
    );
    return () => animation.cancel();
  }, [endpoint]);

  useEffect(() => {
    const node = gl.current;
    if (!node || !showDetails || !matchMedia("(min-width: 900px)").matches
      || (navigator.hardwareConcurrency ?? 2) < 4 || matchMedia("(prefers-reduced-data: reduce)").matches) return;
    let stopped = false;
    let cleanup: (() => void) | undefined;
    const cancel = afterInteraction(() => {
      const context = document.createElement("canvas").getContext("webgl2");
      if (!context) return;
      context.getExtension("WEBGL_lose_context")?.loseContext();
      void loadRenderer().then(({ draw, data }) => {
        if (!stopped) cleanup = draw(node, [centerX, latitude(centerY)], unit, data, palette);
      }).catch(() => { if (!stopped) node.style.opacity = "0"; });
    });
    return () => { stopped = true; cancel(); cleanup?.(); };
  }, [showDetails, centerX, centerY, unit, width, height]);

  const frame = `0 0 ${width} ${height}`;
  const points = line.map(([x, y]) => {
    const p = camera.pixel(x, y);
    return p.left.toFixed(2) + "," + p.top.toFixed(2);
  }).join(" ");
  return <div className="pointer-events-none absolute inset-0" aria-hidden>
    <svg width="100%" height="100%" viewBox={frame} preserveAspectRatio="none" style={{ backgroundColor: palette.sea }}>
      <g transform={`translate(${width / 2} ${height / 2}) scale(${unit}) translate(${-centerX} ${centerY})`}>
        {keys.map((k, i) => <use key={k} href={"/geo/sakha-schematic.svg#" + k}
          fill={i < 2 ? palette[k] : "none"} stroke={i === 0 ? palette.boundary : i === 1 ? palette.border : palette[k]}
          strokeWidth={widths[i] / unit} strokeLinejoin="round" />)}
      </g>
    </svg>
    {showDetails && <div ref={gl} className="absolute inset-0 opacity-0" />}
    <svg className="absolute inset-0" width="100%" height="100%" viewBox={frame} preserveAspectRatio="none">
      <g stroke={palette.graticule} strokeOpacity=".3" strokeWidth=".65">
        {[100, 110, 120, 130, 140, 150, 160].map(lng => {
          const x = (width / 2 + (lng - centerX) * unit).toFixed(2);
          return <line key={lng} x1={x} x2={x} y2={height} />;
        })}
        {[55, 60, 65, 70, 75].map(lat => {
          const y = (height / 2 - (north(lat) - centerY) * unit).toFixed(2);
          return <line key={lat} y1={y} y2={y} x2={width} />;
        })}
      </g>
      {points && <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline points={points} stroke={palette.casing} strokeWidth="6" />
        <polyline ref={path} points={points} pathLength="1" strokeDasharray="1" stroke={palette.line} strokeWidth="3.5" />
      </g>}
    </svg>
  </div>;
});
