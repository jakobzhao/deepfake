export interface GeocodeHit {
  label: string;
  lat: number;
  lon: number;
  bbox?: [number, number, number, number]; // south, north, west, east
}

export async function geocode(query: string): Promise<GeocodeHit[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "5");

  const res = await fetch(url.toString(), {
    headers: { "Accept-Language": "en" },
  });
  if (!res.ok) throw new Error(`geocode ${res.status}`);
  const arr = (await res.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
    boundingbox: [string, string, string, string];
  }>;
  return arr.map((h) => ({
    label: h.display_name,
    lat: parseFloat(h.lat),
    lon: parseFloat(h.lon),
    bbox: h.boundingbox.map(parseFloat) as [number, number, number, number],
  }));
}
