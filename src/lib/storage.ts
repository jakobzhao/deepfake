const KEY = "deepfake-geo:openai-key";
const MODEL = "deepfake-geo:model";
const EXAMPLES = "deepfake-geo:saved-examples";
const DEFAULT_MODEL = "gpt-image-2";

export function getApiKey(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setApiKey(value: string): void {
  localStorage.setItem(KEY, value);
}

export function clearApiKey(): void {
  localStorage.removeItem(KEY);
}

export function getModel(): string {
  try {
    return localStorage.getItem(MODEL) || DEFAULT_MODEL;
  } catch {
    return DEFAULT_MODEL;
  }
}

export function setModel(value: string): void {
  localStorage.setItem(MODEL, value);
}

export interface SavedExampleRecord {
  id: string;
  prompt: string;
  createdAt: number;
  shape: {
    kind: "rectangle" | "polygon";
    bounds: [[number, number], [number, number]];
    points?: Array<[number, number]>;
  };
  overlayBounds: [[number, number], [number, number]];
  imageDataUrl?: string;
  imageUrl?: string;
}

export function getSavedExamples(): SavedExampleRecord[] {
  try {
    const raw = localStorage.getItem(EXAMPLES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setSavedExamples(records: SavedExampleRecord[]): void {
  localStorage.setItem(EXAMPLES, JSON.stringify(records));
}
