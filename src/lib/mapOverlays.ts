import L from "leaflet";
import type { Bounds, LngLat } from "./geo";

const ACCENT = "#22d3ee";
const HIGHLIGHT_STYLE: L.PathOptions = {
  color: ACCENT,
  weight: 2,
  dashArray: "6 4",
  fillColor: ACCENT,
  fillOpacity: 0.06,
  interactive: false,
};

let highlightLayer: L.Layer | null = null;
let highlightMap: L.Map | null = null;

export function ensureHighlightLayers(_map: L.Map): void {
  // Leaflet creates layers on demand; nothing to pre-allocate.
  void _map;
}

export function setHighlight(
  map: L.Map,
  geom:
    | { kind: "rectangle"; bounds: Bounds }
    | { kind: "polygon"; points: LngLat[] }
    | null,
): void {
  // Remove the previous highlight regardless of which map it was on.
  if (highlightLayer && highlightMap) {
    highlightMap.removeLayer(highlightLayer);
  }
  highlightLayer = null;
  highlightMap = null;
  if (!geom) return;

  if (geom.kind === "rectangle") {
    const b = geom.bounds;
    highlightLayer = L.rectangle(
      L.latLngBounds(L.latLng(b.south, b.west), L.latLng(b.north, b.east)),
      HIGHLIGHT_STYLE,
    ).addTo(map);
  } else {
    highlightLayer = L.polygon(
      geom.points.map((p) => L.latLng(p.lat, p.lng)),
      HIGHLIGHT_STYLE,
    ).addTo(map);
  }
  highlightMap = map;
}

/** Add a deepfake image overlay to the map. */
export function addImageOverlay(
  map: L.Map,
  _id: string,
  url: string,
  bounds: Bounds,
): { setOpacity: (v: number) => void; remove: () => void } {
  void _id;
  const overlay = L.imageOverlay(
    url,
    L.latLngBounds(L.latLng(bounds.south, bounds.west), L.latLng(bounds.north, bounds.east)),
    { opacity: 1, interactive: false },
  ).addTo(map);
  return {
    setOpacity: (v) => overlay.setOpacity(v),
    remove: () => overlay.remove(),
  };
}
