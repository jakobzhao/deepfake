import { useEffect, useRef } from "react";
import L from "leaflet";
import type { Bounds, LngLat } from "../lib/geo";
import { boundsFromPoints } from "../lib/geo";

export type SelectionShape =
  | { kind: "rectangle"; bounds: Bounds }
  | { kind: "polygon"; points: LngLat[]; bounds: Bounds };

interface Args {
  map: L.Map | null;
  enabled: boolean;
  mode: "rectangle" | "polygon";
  onComplete: (shape: SelectionShape) => void;
  onDraftChange?: (pointCount: number) => void;
}

const ACCENT = "#22d3ee";
const DRAFT_STYLE: L.PathOptions = {
  color: ACCENT,
  weight: 2,
  dashArray: "6 4",
  fillColor: ACCENT,
  fillOpacity: 0.12,
  interactive: false,
};

export function useSelection({ map, enabled, mode, onComplete, onDraftChange }: Args) {
  const startRef = useRef<L.LatLng | null>(null);
  const rectRef = useRef<L.Rectangle | null>(null);
  const pointsRef = useRef<L.LatLng[]>([]);
  const polyRef = useRef<L.Layer | null>(null);
  const finishRef = useRef<() => boolean>(() => false);

  finishRef.current = () => {
    if (!map || pointsRef.current.length < 3) return false;
    const points = pointsRef.current.map((p): LngLat => ({ lat: p.lat, lng: p.lng }));
    const bounds = boundsFromPoints(points);
    pointsRef.current = [];
    polyRef.current?.remove();
    polyRef.current = null;
    onDraftChange?.(0);
    onComplete({ kind: "polygon", points, bounds });
    return true;
  };

  useEffect(() => {
    if (!map) return;

    const container = map.getContainer();

    if (!enabled) {
      map.dragging.enable();
      map.boxZoom.enable();
      map.doubleClickZoom.enable();
      container.style.cursor = "";
      return;
    }

    if (mode === "rectangle") {
      map.dragging.disable();
      map.doubleClickZoom.enable();
    } else {
      map.dragging.enable();
      map.doubleClickZoom.disable();
    }
    map.boxZoom.disable();
    container.style.cursor = mode === "rectangle" ? "crosshair" : "copy";

    const onDown = (e: L.LeafletMouseEvent) => {
      if (mode !== "rectangle") return;
      startRef.current = e.latlng;
      rectRef.current?.remove();
      rectRef.current = null;
    };

    const onMove = (e: L.LeafletMouseEvent) => {
      if (mode === "polygon") {
        if (pointsRef.current.length === 0) return;
        const preview = [...pointsRef.current, e.latlng];
        polyRef.current?.remove();
        polyRef.current =
          preview.length >= 3
            ? L.polygon(preview, DRAFT_STYLE).addTo(map)
            : L.polyline(preview, DRAFT_STYLE).addTo(map);
        return;
      }
      if (!startRef.current) return;
      const bounds = L.latLngBounds(startRef.current, e.latlng);
      if (!rectRef.current) {
        rectRef.current = L.rectangle(bounds, DRAFT_STYLE).addTo(map);
      } else {
        rectRef.current.setBounds(bounds);
      }
    };

    const onUp = (e: L.LeafletMouseEvent) => {
      if (mode !== "rectangle") return;
      if (!startRef.current) return;
      const start = startRef.current;
      startRef.current = null;
      const bounds = L.latLngBounds(start, e.latlng);
      const sw = map.latLngToContainerPoint(bounds.getSouthWest());
      const ne = map.latLngToContainerPoint(bounds.getNorthEast());
      if (Math.abs(sw.x - ne.x) < 5 || Math.abs(sw.y - ne.y) < 5) {
        rectRef.current?.remove();
        rectRef.current = null;
        return;
      }
      rectRef.current?.remove();
      rectRef.current = null;
      onComplete({
        kind: "rectangle",
        bounds: {
          west: bounds.getWest(),
          east: bounds.getEast(),
          south: bounds.getSouth(),
          north: bounds.getNorth(),
        },
      });
    };

    const onClick = (e: L.LeafletMouseEvent) => {
      if (mode !== "polygon") return;
      pointsRef.current = [...pointsRef.current, e.latlng];
      onDraftChange?.(pointsRef.current.length);
      polyRef.current?.remove();
      polyRef.current =
        pointsRef.current.length >= 3
          ? L.polygon(pointsRef.current, DRAFT_STYLE).addTo(map)
          : L.polyline(pointsRef.current, DRAFT_STYLE).addTo(map);
    };

    const onDblClick = (e: L.LeafletMouseEvent) => {
      if (mode !== "polygon") return;
      L.DomEvent.stop(e);
      finishRef.current();
    };

    map.on("mousedown", onDown);
    map.on("mousemove", onMove);
    map.on("mouseup", onUp);
    map.on("click", onClick);
    map.on("dblclick", onDblClick);

    return () => {
      map.off("mousedown", onDown);
      map.off("mousemove", onMove);
      map.off("mouseup", onUp);
      map.off("click", onClick);
      map.off("dblclick", onDblClick);
      map.dragging.enable();
      map.boxZoom.enable();
      map.doubleClickZoom.enable();
      container.style.cursor = "";
    };
  }, [map, enabled, mode, onComplete, onDraftChange]);

  return {
    clearDraft: () => {
      pointsRef.current = [];
      startRef.current = null;
      rectRef.current?.remove();
      rectRef.current = null;
      polyRef.current?.remove();
      polyRef.current = null;
      onDraftChange?.(0);
    },
    finishPolygon: () => finishRef.current(),
  };
}
