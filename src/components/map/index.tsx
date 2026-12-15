"use client";

import { MapPin, Minus, Plus, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Direction, Tracking } from "@/lib/contracts";
import { route, view, yakutsk, type Location } from "./geometry";
import { Layers } from "./layers";

function useMap(destination?: Location, detail = false) {
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 540, height: 390 });
  const [zoom, setZoom] = useState(1);
  const [previous, setPrevious] = useState(destination?.name);
  // A different destination should start with both ends in view, even if
  // the previous one was zoomed in from the map controls.
  if (previous !== destination?.name) {
    setPrevious(destination?.name);
    setZoom(1);
  }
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

const smallPrint = <span className="pointer-events-none absolute right-0 bottom-0 rounded-tl-md bg-background/95 px-2 py-1 text-[10px] font-medium text-muted-foreground">
  Natural Earth · GeoNames CC BY 4.0
</span>;

const mainPlaces = ["Тикси", "Мирный", "Черский", "Оленёк", "Нерюнгри", "Чокурдах", "Усть-Нера",
  "Ленск", "Жиганск", "Саскылах", "Белая Гора", "Хандыга", "Сангар", "Олёкминск", "Батагай", "Вилюйск", "Зырянка"];

type Camera = ReturnType<typeof view>;
type Point = { left: number; top: number };

function inside({ left, top }: Point, { width, height }: Camera) {
  return left > 6 && left < width - 6 && top > 10 && top < height - 10;
}

const zoomControl = { inset: 16, size: 44 };
const zoomButtonSize = { width: zoomControl.size, height: zoomControl.size };
const labelHeight = 30;
const labelPadding = 8;

function labelPoint(point: Point, camera: Camera, name: string, above: boolean, hasZoom: boolean) {
  // Allow 12px per Cyrillic glyph at this font size, plus badge padding.
  const half = Math.min(camera.width / 2 - labelPadding, name.length * 6 + 14);
  let left = Math.min(camera.width - half - labelPadding, Math.max(half + labelPadding, point.left));
  let top = Math.min(camera.height - 23, Math.max(23, point.top + (above ? -32 : 32)));

  if (hasZoom) {
    // Same dimensions as the two rendered zoom buttons, plus space for their focus ring.
    const gap = 8;
    const rightOfZoom = zoomControl.inset + zoomControl.size + gap;
    const aboveZoom = camera.height - zoomControl.inset - 2 * zoomControl.size - gap;
    const belowZoom = camera.height - zoomControl.inset + gap;
    if (left - half < rightOfZoom && top + labelHeight / 2 > aboveZoom && top - labelHeight / 2 < belowZoom) {
      if (rightOfZoom + 2 * half <= camera.width - labelPadding) left = rightOfZoom + half;
      else top = aboveZoom - labelHeight / 2;
    }
  }
  return { left, top, half };
}

// Keep the server-rendered endpoints aligned with the responsive SVG even
// before ResizeObserver has measured the real viewport.
function position(point: Point, camera: Camera) {
  return {
    left: (100 * point.left / camera.width).toFixed(3) + "%",
    top: (100 * point.top / camera.height).toFixed(3) + "%",
  };
}

function Stops({ camera, directions, labels, choose }: {
  camera: Camera; directions: Direction[]; labels: (Point & { half: number })[]; choose: (id: string) => void;
}) {
  const taken = [...labels];
  const dots: Point[] = [];
  const rank = (name: string) => mainPlaces.includes(name) ? mainPlaces.indexOf(name) : 99;
  // Close towns share a patch of the map at this scale. Keep the higher
  // priority target clickable; the full list is always in the route picker.
  const places = [...directions].sort((a, b) => rank(a.name) - rank(b.name)).flatMap(d => {
    const point = camera.pixel(d.lng, d.lat);
    const { left, top } = point;
    if (left < 16 || left > camera.width - 16 || top < 16 || top > camera.height - 28
      || (left < 73 && (top < 78 || top > camera.height - 118))
      || taken.some(t => Math.abs(t.left - left) < t.half + 15 && Math.abs(t.top - top) < 30)
      || dots.some(t => Math.abs(t.left - left) < 32 && Math.abs(t.top - top) < 32)) return [];
    dots.push(point);
    return [{ id: d.id, name: d.name, point }];
  });
  return places.map(({ id, name, point }) => {
    const half = name.length * 4.5 + 5;
    const label = [1, -1].map(side => ({ left: point.left + side * (half + 8), top: point.top, half }))
      .find(p => p.left > half + 3 && p.left < camera.width - half - 3
        && (p.left - half > 64 || (p.top > 60 && p.top < camera.height - 110))
        && !dots.some(t => Math.abs(p.left - t.left) < half + (point === t ? 6 : 17) && Math.abs(p.top - t.top) < 23)
        && !taken.some(t => Math.abs(p.left - t.left) < t.half + half && Math.abs(p.top - t.top) < 23));
    if (label) taken.push(label);
    return <button type="button" key={id} onClick={event => {
      const figure = event.currentTarget.closest("figure");
      choose(id);
      if (event.detail === 0) requestAnimationFrame(() => figure?.focus({ preventScroll: true }));
    }} aria-label={`На карте · ${name}`} title={name}
      className="group absolute grid size-7 -translate-1/2 place-items-center rounded-full hover:z-20 focus-visible:z-20 focus-visible:outline-white" style={position(point, camera)}>
      <span className="size-2.5 rounded-full border-2 border-white bg-[#44474f] shadow-sm group-hover:scale-150 group-hover:bg-primary motion-safe:transition-transform" />
      <span className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-sm bg-[#32343a]/90 px-0.5 text-xs font-semibold text-white group-hover:bg-primary group-focus-visible:bg-primary ${(label?.left ?? camera.width / 2) > point.left ? "left-[21px]" : "right-[21px]"} ${label ? "" : "hidden group-hover:block group-focus-visible:block"}`}>{name}</span>
    </button>;
  });
}

function NorthMark() {
  return <svg aria-hidden className="pointer-events-none absolute top-4 left-4 size-11 rounded-full bg-background/95 text-foreground" viewBox="0 0 44 44">
    <text x="22" y="12" fill="currentColor" textAnchor="middle" fontWeight="750" fontSize="9">С</text>
    <path d="M22 15 30 35 22 30 14 35Z" fill="none" stroke="currentColor" strokeLinejoin="round" />
    <path d="M22 15V30L14 35Z" fill="currentColor" />
  </svg>;
}

export function RouteMap({ destination, status, directions, onSelect }: Pick<Tracking, "destination" | "status"> & {
  directions?: Direction[]; onSelect?: (id: string) => void;
}) {
  const { container, camera, zoom, setZoom } = useMap(destination, !directions);
  const [enhance, setEnhance] = useState(false);
  const line = useMemo(() => route(destination), [destination]);
  const origin = camera.pixel(yakutsk.lng, yakutsk.lat);
  const target = camera.pixel(destination.lng, destination.lat);
  const northbound = target.top <= origin.top;
  const from = labelPoint(origin, camera, yakutsk.name, !northbound, !!directions);
  const to = labelPoint(target, camera, destination.name, northbound, !!directions);
  const progress = status === "confirmed" ? 0 : status === "in_transit" ? 20 : 40;
  const [x, y] = line[progress];
  const selectable = directions?.filter(d => d.name !== destination.name && d.active);
  const label = `Якутск → ${destination.name}`;
  const district = directions?.find(d => d.name === destination.name)?.district;
  return <figure aria-label={label} tabIndex={directions ? -1 : undefined} className="min-w-0 rounded-2xl">
    <div ref={container} onClick={() => setEnhance(true)}
      className={`relative isolate overflow-hidden rounded-[1.25rem] bg-muted select-none ${directions ? "h-[clamp(300px,83vw,460px)] lg:h-[clamp(412px,35vw,504px)]" : "h-[270px]"}`}>
      <Layers camera={camera} line={line} enhance={enhance} />
      {directions && <NorthMark />}
      {onSelect && selectable && <Stops camera={camera} directions={selectable} labels={[from, to, { ...origin, half: 13 }, { ...target, half: 13 }]}
        choose={onSelect} />}
      <div className="pointer-events-none absolute inset-0 text-[13px] font-extrabold">
        {inside(origin, camera) && <>
          <span style={position(origin, camera)} className="absolute size-4 -translate-1/2 rounded-full border-[3px] border-white bg-foreground shadow" />
          <span style={{ ...position(from, camera), maxWidth: 2 * from.half, height: labelHeight }} className="absolute -translate-1/2 truncate rounded-full bg-background px-3 leading-[30px] shadow-sm">Якутск</span>
        </>}
        <span style={position(target, camera)} className="absolute size-[18px] -translate-1/2 rounded-full border-[3px] border-primary bg-[#91b7ff] shadow-md ring-[5px] ring-[#91b7ff]/30" />
        <span style={{ ...position(to, camera), maxWidth: 2 * to.half, height: labelHeight }} title={destination.name} className="absolute -translate-1/2 truncate rounded-full border border-[#91b7ff]/60 bg-primary px-3 leading-7 text-white shadow-sm">{destination.name}</span>
        {!directions && status !== "cancelled" && <span style={position(camera.pixel(x, y), camera)}
          className="absolute -translate-1/2 rounded-full bg-foreground p-1.5 text-white shadow-sm">
          <Truck size={18} />
        </span>}
      </div>
      {directions && <div style={{ left: zoomControl.inset, bottom: zoomControl.inset }} className="absolute grid divide-y divide-border rounded-full bg-background shadow-sm">
        <button style={zoomButtonSize} className="grid place-items-center disabled:opacity-40" type="button" aria-label="Приблизить пункт назначения"
          disabled={zoom >= 8} onClick={() => setZoom(zoom * 2)}><Plus size={18} /></button>
        <button style={zoomButtonSize} className="grid place-items-center disabled:opacity-40" type="button" aria-label="Отдалить карту"
          disabled={zoom === 1} onClick={() => setZoom(zoom / 2)}><Minus size={18} /></button>
      </div>}
      {smallPrint}
    </div>
    {directions ? <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground">
      <span className="min-w-0 wrap-anywhere">{district ?? label}</span>
      <span className="tabular-nums">{destination.lat.toFixed(3)}° с. ш. · {destination.lng.toFixed(3)}° в. д.</span>
    </figcaption> : <figcaption className="mt-2 text-xs text-muted-foreground">
      {label}{status === "cancelled" ? " · Доставка отменена" : " · Демонстрация движения по этапам"}
    </figcaption>}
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
    <Layers camera={camera} />
    <span className="absolute rounded bg-white px-1 text-xs font-bold" style={origin}>• Якутск</span>
    {inside(pin, camera) && <MapPin className="absolute -translate-x-1/2 -translate-y-full fill-primary text-white" size={30} style={pin} />}
    {smallPrint}
  </div>;
}
