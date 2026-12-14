import type { Tracking } from "@/lib/contracts";

export type Location = Tracking["destination"];
export const yakutsk = { name: "Якутск", lng: 129.723, lat: 62.031 };
const degree = Math.PI / 180;

export function north(lat: number) {
  return Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * degree)) / degree;
}

export function latitude(y: number) {
  return Math.atan(Math.sinh(y * degree)) / degree;
}

// Mercator in degrees. One common projection for SVG, click positions and WebGL.
export function view(width: number, height: number, zoom: number, destination?: Location, detail = false) {
  const x = 132, y = 90;
  const scale = Math.min(width / 68, height / 48);
  const endX = destination?.lng ?? x, endY = destination ? north(destination.lat) : y;
  const remote = Math.abs(endX - x) * scale > width / 2 - 22 || Math.abs(endY - y) * scale > height / 2 - 28;
  const startY = north(yakutsk.lat);
  const fit = Math.min((width - 80) / Math.abs(endX - yakutsk.lng), (height - 100) / Math.abs(endY - startY));
  const span = Math.hypot(endX - yakutsk.lng, endY - startY);
  const nearby = detail && span > 0 && span * scale < 95;
  const centerX = zoom > 1 ? endX : remote || nearby ? (endX + yakutsk.lng) / 2 : x;
  const centerY = zoom > 1 ? endY : remote || nearby ? (endY + startY) / 2 : y;
  const unit = Math.min(nearby ? 95 / span : scale, fit) * zoom;
  return {
    centerX, centerY, unit, width, height,
    pixel(lng: number, lat: number) {
      return { left: width / 2 + (lng - centerX) * unit, top: height / 2 - (north(lat) - centerY) * unit };
    },
    coordinates(left: number, top: number) {
      return [centerX + (left - width / 2) / unit, latitude(centerY - (top - height / 2) / unit)];
    },
  };
}

export function route(destination: Location) {
  const dx = destination.lng - yakutsk.lng;
  const dy = north(destination.lat) - north(yakutsk.lat);
  return Array.from({ length: 41 }, (_, i) => {
    const t = i / 40;
    const bend = .58 * t * (1 - t);
    return [yakutsk.lng + dx * t - dy * bend, latitude(north(yakutsk.lat) + dy * t + dx * bend)];
  });
}
