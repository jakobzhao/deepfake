import { useEffect, useRef } from "react";
import L from "leaflet";

interface Props {
  onMapReady: (map: L.Map) => void;
}

const ESRI_ATTRIBUTION =
  "Imagery © Esri, Maxar, Earthstar Geographics, CNES/Airbus DS";

export function MapView({ onMapReady }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    // Default view: University of Washington main campus, Seattle.
    const map = L.map(containerRef.current, {
      center: [47.6553, -122.3035],
      zoom: 16,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: ESRI_ATTRIBUTION,
        maxZoom: 19,
        crossOrigin: true,
      },
    ).addTo(map);

    // Zoom is the most-used control — keep it at the top-left where the
    // pointer naturally lands. Scale + attribution stack quietly bottom-left.
    L.control.zoom({ position: "topleft" }).addTo(map);
    L.control.scale({ position: "bottomleft", imperial: false }).addTo(map);
    L.control.attribution({ position: "bottomleft" }).addTo(map);

    mapRef.current = map;
    onMapReady(map);

    // Re-measure when the container is resized (single panel layout can shift).
    const ro = new ResizeObserver(() => {
      try {
        map.invalidateSize();
      } catch {
        /* detached */
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <div ref={containerRef} className="absolute inset-0" />;
}
