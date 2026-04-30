import type L from "leaflet";
import type { Bounds } from "./geo";

/** Minimal map surface that capture / selection / overlay code depends on. */
export interface MapLike {
  getViewBounds(): Bounds;
  getSize(): { w: number; h: number };
  getZoom(): number;
}

export function adaptMap(map: L.Map): MapLike {
  return {
    getViewBounds() {
      const b = map.getBounds();
      return {
        west: b.getWest(),
        east: b.getEast(),
        south: b.getSouth(),
        north: b.getNorth(),
      };
    },
    getSize() {
      const s = map.getSize();
      return { w: s.x, h: s.y };
    },
    getZoom() {
      return map.getZoom();
    },
  };
}
