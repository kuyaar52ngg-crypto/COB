import { Map, setWorkerUrl, setWorkerCount, type StyleSpecification } from "maplibre-gl";

setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
setWorkerCount(1);
export function draw(node: HTMLElement, center: [number, number], unit: number,
  data: Record<string, number[][][]>, line: number[][], colors: Record<string, string>) {
  const style: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [{ id: "sea", type: "background", paint: { "background-color": colors.sea } }],
  };
  for (const id of ["land", "sakha", "tributaries", "water", "line"]) {
    const polygon = id === "land" || id === "sakha";
    style.sources[id] = {
      type: "geojson", tolerance: 0, data: {
        type: "Feature", properties: {},
        geometry: polygon ? { type: "MultiPolygon", coordinates: data[id].map(ring => [ring]) }
          : { type: "MultiLineString", coordinates: id === "line" ? [line] : data[id] },
      },
    };
    if (polygon) style.layers.push({ id: id + "-fill", source: id, type: "fill", paint: { "fill-color": colors[id] } });
    style.layers.push({
      id, source: id, type: "line", layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": id === "land" ? colors.boundary : id === "sakha" ? colors.border : colors[id],
        "line-width": ({ land: .8, sakha: 1.35, tributaries: .95, water: 1.8, line: 3 })[id],
        ...(id === "line" && { "line-dasharray": [2, 2] }),
      },
    });
  }
  const map = new Map({
    container: node, style, center, zoom: Math.log2(unit * 360 / 512),
    interactive: false, attributionControl: false, fadeDuration: 0, renderWorldCopies: false,
  });
  const hide = () => { node.style.opacity = "0"; };
  map.on("error", hide);
  map.on("webglcontextlost", hide);
  map.once("idle", () => { node.style.opacity = "1"; });
  return () => { hide(); map.remove(); };
}
