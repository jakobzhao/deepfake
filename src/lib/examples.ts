import {
  getSavedExamples,
  setSavedExamples,
  type SavedExampleRecord,
} from "./storage";

const API_BASE = "/api/examples";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, init);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function loadExamples(): Promise<SavedExampleRecord[]> {
  // The /api/examples endpoint only exists when running `vite dev` (it is a
  // local middleware plugin). When it answers, it is the source of truth.
  if (import.meta.env.DEV) {
    const fromApi = await fetchJson<SavedExampleRecord[]>(API_BASE);
    if (fromApi) return fromApi;
  }

  // In production: merge any shipped manifest examples with the user's
  // browser-local saves. Earlier this returned the manifest unconditionally,
  // which silently swallowed all local saves whenever an empty `[]` manifest
  // existed in dist/.
  const manifestUrl = `${import.meta.env.BASE_URL}examples/manifest.json`;
  const fromStatic = (await fetchJson<SavedExampleRecord[]>(manifestUrl)) ?? [];
  const fromLocal = getSavedExamples();

  const seen = new Set<string>();
  const merged: SavedExampleRecord[] = [];
  for (const rec of [...fromLocal, ...fromStatic]) {
    if (seen.has(rec.id)) continue;
    seen.add(rec.id);
    merged.push(rec);
  }
  return merged;
}

export async function saveExampleRecord(
  record: SavedExampleRecord & { imageDataUrl: string },
): Promise<SavedExampleRecord> {
  if (import.meta.env.DEV) {
    const fromApi = await fetchJson<SavedExampleRecord>(API_BASE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(record),
    });
    if (fromApi) return fromApi;
  }

  const records = getSavedExamples().filter((item) => item.id !== record.id);
  setSavedExamples([record, ...records]);
  return record;
}

export async function deleteExampleRecord(id: string): Promise<void> {
  if (import.meta.env.DEV) {
    try {
      await fetch(`${API_BASE}/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch {
      /* api unavailable */
    }
  }
  setSavedExamples(getSavedExamples().filter((item) => item.id !== id));
}

/**
 * Serialize the user's locally-saved examples into a manifest.json bundle that
 * can be committed to `public/examples/manifest.json` so every visitor sees
 * them as built-in demos. The image data is inlined as base64 data URLs so the
 * bundle is a single self-contained file — no separate PNGs to manage.
 */
export function exportLocalExamplesAsBundle(): {
  json: string;
  count: number;
  bytes: number;
} {
  const records = getSavedExamples();
  const json = JSON.stringify(records, null, 2);
  return { json, count: records.length, bytes: new Blob([json]).size };
}

export function downloadBundle(json: string): void {
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "manifest.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
