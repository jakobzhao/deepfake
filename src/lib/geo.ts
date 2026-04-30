/**
 * Geometry primitives + Web Mercator (EPSG:3857) projection helpers.
 * Used in place of Leaflet's L.LatLng / L.LatLngBounds / CRS so the rest of
 * the codebase stays map-library-agnostic.
 */

export interface LngLat {
  lng: number;
  lat: number;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

const TILE_SIZE = 256;

export function lngLatToWorldPx(lng: number, lat: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPxToLngLat(x: number, y: number, zoom: number): LngLat {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lng, lat };
}

export function boundsFromPoints(points: LngLat[]): Bounds {
  if (points.length === 0) {
    return { west: 0, south: 0, east: 0, north: 0 };
  }
  let west = points[0].lng;
  let east = points[0].lng;
  let south = points[0].lat;
  let north = points[0].lat;
  for (const p of points) {
    if (p.lng < west) west = p.lng;
    if (p.lng > east) east = p.lng;
    if (p.lat < south) south = p.lat;
    if (p.lat > north) north = p.lat;
  }
  return { west, south, east, north };
}

export function boundsToCorners(b: Bounds): {
  nw: LngLat;
  ne: LngLat;
  se: LngLat;
  sw: LngLat;
} {
  return {
    nw: { lng: b.west, lat: b.north },
    ne: { lng: b.east, lat: b.north },
    se: { lng: b.east, lat: b.south },
    sw: { lng: b.west, lat: b.south },
  };
}

/** Tuple form used by maplibre's image source `coordinates`: TL, TR, BR, BL. */
export function boundsToImageCoords(b: Bounds): [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
] {
  return [
    [b.west, b.north],
    [b.east, b.north],
    [b.east, b.south],
    [b.west, b.south],
  ];
}
