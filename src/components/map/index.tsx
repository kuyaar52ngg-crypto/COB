"use client";

import { MapPin, Minus, Plus, Truck } from "lucide-react";
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { Direction, Tracking } from "@/lib/contracts";
import { route, view, yakutsk, type Location } from "./geometry";

const Layers = lazy(() => import("./layers").then(({ Layers }) => ({ default: Layers })).catch(() => ({ default: memo(function Unavailable() { return null; }) })));

function useMap(destination?: Location, detail = false) {
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 540, height: 390 });
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width) setSize({ width: contentRect.width, height: contentRect.height });
    });
    observer.observe(container.current!);
    return () => observer.disconnect();
  }, []);
  const { width, height } = size;
  const camera = useMemo(() => view(width, height, zoom, destination, detail), [width, height, zoom, destination, detail]);
  return { container, camera, zoom, setZoom };
}

const smallPrint = <span className="pointer-events-none absolute right-0 bottom-0 rounded-tl bg-white/90 px-2 py-0.5 text-[10px] font-medium text-[#425367]">
  Natural Earth · GeoNames CC BY 4.0
</span>;

const mainPlaces = ["Тикси", "Мирный", "Черский", "Оленёк", "Нерюнгри", "Чокурдах", "Усть-Нера",
  "Ленск", "Жиганск", "Саскылах", "Белая Гора", "Хандыга", "Сангар", "Олёкминск", "Батагай", "Вилюйск", "Зырянка"];

type Camera = ReturnType<typeof view>;
type Point = { left: number; top: number };

function inside({ left, top }: Point, { width, height }: Camera) {
  return left > 6 && left < width - 6 && top > 10 && top < height - 10;
}

function labelPoint(point: Point, camera: Camera, name: string, above: boolean) {
  const half = Math.min(camera.width / 2 - 8, name.length * 4.6 + 12);
  return {
    left: Math.min(camera.width - half - 5, Math.max(half + 5, point.left)),
    top: Math.min(camera.height - 23, Math.max(20, point.top + (above ? -32 : 32))),
  };
}

function Stops({ camera, directions, labels, choose }: {
  camera: Camera; directions: Direction[]; labels: Point[]; choose: (id: string) => void;
}) {
  const taken = labels.map(p => ({ ...p, half: 52 }));
  const dots = directions.map(d => camera.pixel(d.lng, d.lat));
  const rank = (name: string) => mainPlaces.includes(name) ? mainPlaces.indexOf(name) : 99;
  const places = [...directions].sort((a, b) => rank(a.name) - rank(b.name));
  return places.map(({ id, lat, lng, name }) => {
    const point = camera.pixel(lng, lat);
    if (!inside(point, camera)) return null;
    const half = name.length * 4.3 + 4;
    const label = [1, -1].map(side => ({ left: point.left + side * (half + 7), top: point.top, half }))
      .find(p => p.left > half + 3 && p.left < camera.width - half - 3
        && (p.top < camera.height - 102 || p.left - half > 54)
        && !dots.some(t => Math.abs(p.left - t.left) < half + 5 && Math.abs(p.top - t.top) < 10)
        && !taken.some(t => Math.abs(p.left - t.left) < t.half + half && Math.abs(p.top - t.top) < 22));
    if (label) taken.push(label);
    return <button type="button" key={id} onClick={() => choose(id)} aria-label={`На карте · ${name}`} title={name}
      className="group absolute grid size-6 -translate-1/2 place-items-center rounded-full hover:z-20 focus-visible:z-20" style={point}>
      <span className="size-2.5 rounded-full border-[1.5px] border-white bg-[#436b83] shadow-sm group-hover:scale-150 group-hover:bg-primary" />
      <span className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] font-bold text-[#38536b] [text-shadow:0_0_3px_white,0_0_3px_white] group-hover:rounded group-hover:bg-white group-hover:text-primary group-focus-visible:bg-white ${(label?.left ?? camera.width / 2) > point.left ? "left-[19px]" : "right-[19px]"} ${label ? "" : "hidden group-hover:block group-focus-visible:block"}`}>{name}</span>
    </button>;
  });
}

export function RouteMap({ destination, status, directions, onSelect }: Pick<Tracking, "destination" | "status"> & {
  directions?: Direction[]; onSelect?: (id: string) => void;
}) {
  const { container, camera, zoom, setZoom } = useMap(destination, !directions);
  const line = useMemo(() => route(destination), [destination]);
  const origin = camera.pixel(yakutsk.lng, yakutsk.lat);
  const target = camera.pixel(destination.lng, destination.lat);
  const northbound = target.top <= origin.top;
  const from = labelPoint(origin, camera, yakutsk.name, !northbound);
  const to = labelPoint(target, camera, destination.name, northbound);
  const progress = status === "confirmed" ? 0 : status === "in_transit" ? 20 : 40;
  const [x, y] = line[progress];
  const selectable = directions?.filter(d => d.name !== destination.name && d.active);
  const label = `Якутск → ${destination.name}`;
  return <figure aria-label={label} className="min-w-0">
    <div ref={container} className={`relative isolate overflow-hidden rounded-lg bg-[#e6eef4] select-none ${directions ? "h-[292px] lg:h-[390px]" : "h-[270px]"}`}>
      <Suspense fallback={null}><Layers camera={camera} line={line} /></Suspense>
      {onSelect && selectable && <Stops camera={camera} directions={selectable} labels={[from, to, origin, target]}
        choose={id => { setZoom(1); onSelect(id); }} />}
      <div className="pointer-events-none absolute inset-0 text-[13px] font-extrabold">
        {inside(origin, camera) && <>
          <span style={origin} className="absolute size-4 -translate-1/2 rounded-full border-[3px] border-white bg-[#142d4b] shadow" />
          <span style={from} className="absolute -translate-1/2 rounded-md bg-white px-2.5 py-1 shadow-sm">Якутск</span>
        </>}
        <span style={target} className="absolute size-[18px] -translate-1/2 rounded-full border-[3px] border-white bg-[#175ecd] shadow-md ring-[5px] ring-blue-600/20" />
        <span style={to} title={destination.name} className="absolute max-w-[95%] -translate-1/2 truncate rounded-md bg-[#175ecd] px-2.5 py-1 text-white shadow-sm">{destination.name}</span>
        {!directions && status !== "cancelled" && <span style={camera.pixel(x, y)}
          className="absolute -translate-1/2 rounded-full bg-[#13243a] p-1.5 text-white shadow-sm">
          <Truck size={18} />
        </span>}
      </div>
      {directions && <div className="absolute bottom-3 left-3 grid divide-y divide-border rounded-md bg-white shadow-sm">
        <button className="grid size-11 place-items-center disabled:opacity-40" type="button" aria-label="Приблизить пункт назначения"
          disabled={zoom >= 8} onClick={() => setZoom(zoom * 2)}><Plus size={18} /></button>
        <button className="grid size-11 place-items-center disabled:opacity-40" type="button" aria-label="Отдалить карту"
          disabled={zoom === 1} onClick={() => setZoom(zoom / 2)}><Minus size={18} /></button>
      </div>}
      {smallPrint}
    </div>
    <figcaption className={directions ? "sr-only" : "mt-2 text-xs text-muted-foreground"}>
      {label}{!directions && (status === "cancelled" ? " · Доставка отменена" : " · Демонстрация движения по этапам")}
    </figcaption>
  </figure>;
}

export function PointPicker({ lat, lng, onSelect }: {
  lat?: string | number;
  lng?: string | number;
  onSelect: (lat: number, lng: number) => void;
}) {
  const { container, camera } = useMap();
  const pin = camera.pixel(Number(lng), Number(lat));
  const origin = camera.pixel(yakutsk.lng, yakutsk.lat);
  return <div ref={container} role="img" aria-label="Выбор точки в Якутии"
    className="relative h-[220px] cursor-crosshair overflow-hidden rounded-lg bg-muted"
    onClick={event => {
      const bounds = event.currentTarget.getBoundingClientRect();
      const [lng, lat] = camera.coordinates(event.clientX - bounds.left, event.clientY - bounds.top);
      onSelect(Number(lat.toFixed(5)), Number(lng.toFixed(5)));
    }}>
    <Suspense fallback={null}><Layers camera={camera} line={[]} /></Suspense>
    <span className="absolute rounded bg-white px-1 text-xs font-bold" style={origin}>• Якутск</span>
    {inside(pin, camera) && <MapPin className="absolute -translate-x-1/2 -translate-y-full fill-primary text-white" size={30} style={pin} />}
    {smallPrint}
  </div>;
}
