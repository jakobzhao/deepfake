import { useCallback, useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { MapView } from "./components/MapView";
import { useSelection, type SelectionShape } from "./components/useSelection";
import { WelcomeModal } from "./components/WelcomeModal";
import { captureContextAndMask, cropResult } from "./lib/capture";
import { editImage, listImageModels, type EditQuality } from "./lib/openai";
import { geocode, type GeocodeHit } from "./lib/geocode";
import { hasAcknowledged } from "./lib/acknowledgement";
import { getLang, setLang, t, type Lang } from "./lib/i18n";
import {
  getApiKey,
  setApiKey,
  clearApiKey,
  getModel,
  setModel,
  type SavedExampleRecord,
} from "./lib/storage";
import {
  deleteExampleRecord,
  downloadBundle,
  exportLocalExamplesAsBundle,
  loadExamples,
  saveExampleRecord,
} from "./lib/examples";
import { adaptMap } from "./lib/mapAdapter";
import { addImageOverlay, ensureHighlightLayers, setHighlight } from "./lib/mapOverlays";
import type { Bounds, LngLat } from "./lib/geo";

interface OverlayHandle {
  setOpacity: (v: number) => void;
  remove: () => void;
}

interface HistoryEntry {
  id: string;
  prompt: string;
  shape: SelectionShape;
  bounds: Bounds;
  overlayBounds: Bounds;
  resultUrl: string;
  createdAt: number;
  overlay: OverlayHandle;
  saved: boolean;
  imageDataUrl?: string;
}

const APP_URL = "https://jakobzhao.github.io/deepfake/";
const YEAR = new Date().getFullYear();
const APA_SOFTWARE = `Zhao, B. (${YEAR}). Deepfake Geography [Computer software]. Humanistic GIS Lab, University of Washington. ${APP_URL}`;
const APA_PAPER = `Zhao, B., Zhang, S., Xu, C., Sun, Y., & Deng, C. (2021). Deep fake geography? When geospatial data encounter artificial intelligence. Cartography and Geographic Information Science, 48(4), 338–352.`;

const boundsToTuple = (b: Bounds): [[number, number], [number, number]] => [
  [b.south, b.west],
  [b.north, b.east],
];
const tupleToBounds = (tup: [[number, number], [number, number]]): Bounds => ({
  south: tup[0][0],
  west: tup[0][1],
  north: tup[1][0],
  east: tup[1][1],
});

const shapeToRecord = (shape: SelectionShape): SavedExampleRecord["shape"] => ({
  kind: shape.kind,
  bounds: boundsToTuple(shape.bounds),
  points: shape.kind === "polygon" ? shape.points.map((p) => [p.lat, p.lng]) : undefined,
});

const recordToShape = (record: SavedExampleRecord): SelectionShape => {
  const bounds = tupleToBounds(record.shape.bounds);
  if (record.shape.kind === "polygon" && record.shape.points?.length) {
    return {
      kind: "polygon",
      points: record.shape.points.map((p): LngLat => ({ lat: p[0], lng: p[1] })),
      bounds,
    };
  }
  return { kind: "rectangle", bounds };
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read image"));
    reader.readAsDataURL(blob);
  });

const fitMapToBounds = (map: L.Map, b: Bounds, padding = 60) => {
  map.fitBounds(
    L.latLngBounds(L.latLng(b.south, b.west), L.latLng(b.north, b.east)),
    { padding: [padding, padding], animate: true },
  );
};

// Centered zoom for history-item clicks: keep the item visibly small
// (generous breathing room) and offset to avoid the right-side studio panel.
const PANEL_WIDTH_PX = 22 * 16 + 24; // 22rem + 24px gap
const focusOnSelection = (map: L.Map, b: Bounds) => {
  const bounds = L.latLngBounds(L.latLng(b.south, b.west), L.latLng(b.north, b.east));
  // Pick the zoom fitBounds would normally settle on with our usual padding,
  // then back off 3 levels so the user lands with much more surrounding
  // context — easier to recognize where the edit is.
  const horizPad = (140 + PANEL_WIDTH_PX + 60) / 2;
  const vertPad = 140;
  const tightZoom = map.getBoundsZoom(bounds, false, L.point(horizPad, vertPad));
  const targetZoom = Math.max(1, Math.min(17, tightZoom) - 3);
  // Shift the map center east by half the panel width so the selection sits
  // in the visible (non-panel) portion of the map rather than under the panel.
  const centerPx = map.project(bounds.getCenter(), targetZoom);
  const offsetCenter = map.unproject(
    centerPx.add(L.point(PANEL_WIDTH_PX / 2, 0)),
    targetZoom,
  );
  map.setView(offsetCenter, targetZoom, { animate: true });
};

export default function App() {
  const [acked, setAcked] = useState(hasAcknowledged());
  const [lang, setLangState] = useState<Lang>(getLang());
  const s = t(lang);
  const switchLang = (next: Lang) => {
    setLangState(next);
    setLang(next);
  };

  const [map, setMap] = useState<L.Map | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectionTool, setSelectionTool] = useState<"rectangle" | "polygon">("rectangle");
  const [polygonDraftCount, setPolygonDraftCount] = useState(0);
  const [selection, setSelection] = useState<SelectionShape | null>(null);
  const [prompt, setPrompt] = useState("");
  const [quality, setQuality] = useState<EditQuality>("high");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");
  const [hasKey, setHasKey] = useState(!!getApiKey());
  const [modelInput, setModelInput] = useState(getModel());
  const [availableModels, setAvailableModels] = useState<string[] | null>(null);
  const [listingModels, setListingModels] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showCite, setShowCite] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [pendingHighlight, setPendingHighlight] = useState<SelectionShape | null>(null);
  const [hoverHighlight, setHoverHighlight] = useState<SelectionShape | null>(null);
  const highlight = hoverHighlight ?? pendingHighlight;

  const onSelectionComplete = useCallback((shape: SelectionShape) => {
    setSelection(shape);
    setSelectionMode(false);
    setPendingHighlight(shape);
    setPolygonDraftCount(0);
  }, []);

  const { clearDraft, finishPolygon } = useSelection({
    map,
    enabled: selectionMode,
    mode: selectionTool,
    onComplete: onSelectionComplete,
    onDraftChange: setPolygonDraftCount,
  });

  // Render highlight on map.
  useEffect(() => {
    if (!map) return;
    ensureHighlightLayers(map);
    if (!highlight) {
      setHighlight(map, null);
      return;
    }
    setHighlight(
      map,
      highlight.kind === "rectangle"
        ? { kind: "rectangle", bounds: highlight.bounds }
        : { kind: "polygon", points: highlight.points },
    );
  }, [map, highlight]);

  // Restore saved examples once the map is ready.
  useEffect(() => {
    if (!map) return;
    let cancelled = false;
    (async () => {
      const saved = await loadExamples();
      if (cancelled || saved.length === 0) return;
      setHistory((current) => {
        const seen = new Set(current.map((it) => it.id));
        const restored: HistoryEntry[] = saved
          .filter((rec) => !seen.has(rec.id) && (rec.imageDataUrl || rec.imageUrl))
          .map((rec) => {
            const shape = recordToShape(rec);
            const overlayBounds = tupleToBounds(rec.overlayBounds);
            const url = rec.imageDataUrl ?? rec.imageUrl ?? "";
            const handle = addImageOverlay(map, rec.id, url, overlayBounds);
            return {
              id: rec.id,
              prompt: rec.prompt,
              shape,
              bounds: shape.bounds,
              overlayBounds,
              resultUrl: url,
              createdAt: rec.createdAt,
              overlay: handle,
              saved: true,
              imageDataUrl: rec.imageDataUrl,
            };
          });
        return [...restored, ...current];
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [map]);

  // Search box.
  const [search, setSearch] = useState("");
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const onSearch = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!search.trim()) return;
      try {
        const h = await geocode(search.trim());
        setHits(h);
      } catch (err) {
        setError(String(err));
      }
    },
    [search],
  );

  const flyTo = (h: GeocodeHit) => {
    if (!map) return;
    if (h.bbox) {
      const [bs, bn, bw, be] = h.bbox;
      fitMapToBounds(map, { south: bs, north: bn, west: bw, east: be });
    } else {
      map.setView([h.lat, h.lon], 15);
    }
    setHits([]);
    setSearch(h.label.split(",")[0] ?? "");
  };

  const clearSelection = () => {
    setSelection(null);
    setPendingHighlight(null);
    clearDraft();
  };

  const onGenerate = async () => {
    setError(null);
    if (!selection) {
      setError(s.err_select);
      return;
    }
    if (!prompt.trim()) {
      setError(s.err_prompt);
      return;
    }
    const apiKey = getApiKey();
    if (!apiKey) {
      setShowSettings(true);
      setError(s.err_key);
      return;
    }
    if (!map) return;

    setBusy(true);
    try {
      const cap = await captureContextAndMask(selection, adaptMap(map));

      const minDim = Math.min(cap.selectionPxInContext.w, cap.selectionPxInContext.h);
      if (minDim < 64) setError(s.err_small(minDim));

      const sizeStr = `${cap.outputSize.w}x${cap.outputSize.h}` as
        | "1024x1024"
        | "1536x1024"
        | "1024x1536";
      const result = await editImage({
        apiKey,
        model: getModel(),
        imagePng: cap.contextPng,
        maskPng: cap.maskPng,
        prompt: prompt.trim(),
        size: sizeStr,
        quality,
      });

      const cropped = await cropResult(result.pngBlob, cap.selectionPxInContext, cap.outputSize);

      const sb = selection.bounds;
      const dLat = (sb.north - sb.south) * cropped.expandFracH;
      const dLng = (sb.east - sb.west) * cropped.expandFracW;
      const overlayBounds: Bounds = {
        west: sb.west - dLng,
        east: sb.east + dLng,
        south: sb.south - dLat,
        north: sb.north + dLat,
      };

      const id = crypto.randomUUID();
      const overlay = addImageOverlay(map, id, cropped.url, overlayBounds);
      setHistory((h) => [
        {
          id,
          prompt: prompt.trim(),
          shape: selection,
          bounds: selection.bounds,
          overlayBounds,
          resultUrl: cropped.url,
          createdAt: Date.now(),
          overlay,
          saved: false,
        },
        ...h,
      ]);
      setPendingHighlight(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const clearAllOverlays = () => {
    history.forEach((h) => {
      h.overlay.remove();
      if (!h.saved) URL.revokeObjectURL(h.resultUrl);
    });
    setHistory([]);
    setHoverHighlight(null);
  };

  const saveExample = async (entry: HistoryEntry) => {
    try {
      const imageDataUrl: string =
        entry.imageDataUrl ||
        (entry.resultUrl.startsWith("data:")
          ? entry.resultUrl
          : await fetch(entry.resultUrl).then((r) => r.blob()).then(blobToDataUrl));
      const record: SavedExampleRecord = {
        id: entry.id,
        prompt: entry.prompt,
        createdAt: entry.createdAt,
        shape: shapeToRecord(entry.shape),
        overlayBounds: boundsToTuple(entry.overlayBounds),
        imageDataUrl,
      };
      const savedRecord = await saveExampleRecord({ ...record, imageDataUrl });
      const savedUrl = savedRecord.imageUrl ?? savedRecord.imageDataUrl ?? imageDataUrl;
      setHistory((items) =>
        items.map((it) =>
          it.id === entry.id
            ? { ...it, saved: true, resultUrl: savedUrl, imageDataUrl: savedRecord.imageDataUrl }
            : it,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const deleteExample = async (entry: HistoryEntry) => {
    entry.overlay.remove();
    if (!entry.saved) URL.revokeObjectURL(entry.resultUrl);
    if (entry.saved) await deleteExampleRecord(entry.id);
    setHistory((items) => items.filter((it) => it.id !== entry.id));
    setHoverHighlight(null);
  };

  useEffect(() => {
    return () => {
      history.forEach((h) => {
        if (!h.saved) URL.revokeObjectURL(h.resultUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const savedCount = useMemo(() => history.filter((h) => h.saved).length, [history]);

  return (
    <div className="relative w-full h-full text-[color:var(--text)]">
      {!acked && (
        <WelcomeModal
          lang={lang}
          onLangChange={switchLang}
          onAcknowledge={() => setAcked(true)}
        />
      )}
      {/* Defer mounting the map until the user has acknowledged. This avoids
          initializing MapLibre while a full-screen modal occludes the
          container, which on some browsers leaves it in a blank state until a
          later resize. */}
      {acked && <MapView onMapReady={setMap} />}

      {/* Single right-side panel containing everything. */}
      <aside className="absolute top-3 right-3 bottom-3 w-[22rem] max-w-[calc(100vw-1.5rem)] surface rounded-md flex flex-col z-[1100]">
        {/* Header: brand + lang toggle */}
        <header className="flex items-center gap-3 px-4 py-3 border-b border-[color:var(--border)]">
          <img
            src={`${import.meta.env.BASE_URL}favicon.svg`}
            alt=""
            className="h-7 w-7 shrink-0"
          />
          <div className="leading-tight flex-1 min-w-0">
            <div className="text-[14px] font-semibold tracking-tight text-[color:var(--text)] truncate">
              {s.brand}
            </div>
            <div className="text-[11px] text-[color:var(--text-dim)] truncate">{s.sub}</div>
          </div>
          <div className="flex text-[11px] rounded border border-[color:var(--border)] overflow-hidden">
            <button
              type="button"
              onClick={() => switchLang("en")}
              className={`px-2 py-0.5 ${
                lang === "en"
                  ? "bg-[color:var(--text)] text-[color:var(--bg)]"
                  : "text-[color:var(--text-mute)] hover:bg-white/5"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              onClick={() => switchLang("zh")}
              className={`px-2 py-0.5 border-l border-[color:var(--border)] ${
                lang === "zh"
                  ? "bg-[color:var(--text)] text-[color:var(--bg)]"
                  : "text-[color:var(--text-mute)] hover:bg-white/5"
              }`}
            >
              中
            </button>
          </div>
        </header>

        {/* Body — scrollable */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Search */}
          <form onSubmit={onSearch} className="relative">
            <svg
              className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[color:var(--text-dim)]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              id="dfg-search"
              name="search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={s.search}
              aria-label={s.search}
              className="w-full bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded pl-8 pr-2 py-1.5 text-sm outline-none placeholder:text-[color:var(--text-dim)] focus:border-[color:var(--text-mute)]"
            />
            {hits.length > 0 && (
              <ul className="absolute top-full left-0 right-0 mt-1 surface rounded max-h-72 overflow-auto text-sm z-10">
                {hits.map((h, i) => (
                  <li
                    key={i}
                    onClick={() => flyTo(h)}
                    className="px-3 py-2 hover:bg-white/5 cursor-pointer border-b border-[color:var(--border-soft)] last:border-0"
                  >
                    {h.label}
                  </li>
                ))}
              </ul>
            )}
          </form>

          {/* Selection tool */}
          <div>
            <div className="grid grid-cols-2 gap-0 rounded border border-[color:var(--border)] overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => {
                  setSelectionTool("rectangle");
                  setSelectionMode(true);
                  clearSelection();
                }}
                className={`px-2 py-2 transition-colors ${
                  selectionTool === "rectangle"
                    ? "bg-[color:var(--surface-2)] text-[color:var(--accent)] font-medium border-b-2 border-[color:var(--accent)]"
                    : "text-[color:var(--text-mute)] hover:bg-white/5 border-b-2 border-transparent"
                }`}
              >
                {s.rectangle}
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectionTool("polygon");
                  setSelectionMode(true);
                  clearSelection();
                }}
                className={`px-2 py-2 transition-colors border-l border-[color:var(--border)] ${
                  selectionTool === "polygon"
                    ? "bg-[color:var(--surface-2)] text-[color:var(--accent)] font-medium border-b-2 border-b-[color:var(--accent)]"
                    : "text-[color:var(--text-mute)] hover:bg-white/5 border-b-2 border-b-transparent"
                }`}
              >
                {s.polygon}
              </button>
            </div>

            <div className="flex gap-1.5 mt-2">
              <button
                type="button"
                onClick={() => setSelectionMode((m) => !m)}
                className={`flex-1 px-3 py-2 rounded text-sm border ${
                  selectionMode
                    ? "bg-[color:var(--surface-2)] border-[color:var(--text-mute)]"
                    : "bg-[color:var(--surface-2)] border-[color:var(--border)] hover:border-[color:var(--text-dim)]"
                }`}
              >
                {selectionMode
                  ? selectionTool === "polygon"
                    ? s.clickHint
                    : s.dragHint
                  : selection
                    ? s.reSelect
                    : s.selectArea}
              </button>
              {selectionMode && selectionTool === "polygon" && (
                <button
                  type="button"
                  onClick={() => {
                    if (finishPolygon()) setSelectionMode(false);
                  }}
                  disabled={polygonDraftCount < 3}
                  className="px-3 py-2 rounded text-sm bg-[color:var(--surface-2)] border border-[color:var(--border)] hover:border-[color:var(--text-dim)] disabled:opacity-40"
                >
                  {s.finish}
                </button>
              )}
              {selection && (
                <button
                  type="button"
                  onClick={clearSelection}
                  title={s.clear}
                  className="px-2.5 py-2 rounded text-sm bg-[color:var(--surface-2)] border border-[color:var(--border)] hover:border-[color:var(--text-dim)]"
                >
                  ✕
                </button>
              )}
            </div>

            {selection && (
              <div className="mt-2 text-[11px] font-mono text-[color:var(--text-dim)] leading-relaxed">
                {selection.kind === "polygon"
                  ? `${selection.points.length}-pt ${s.poly_label}`
                  : s.rect_label}
                <br />
                SW {selection.bounds.south.toFixed(4)}, {selection.bounds.west.toFixed(4)}
                <br />
                NE {selection.bounds.north.toFixed(4)}, {selection.bounds.east.toFixed(4)}
              </div>
            )}
          </div>

          {/* Prompt */}
          <div>
            <label
              htmlFor="dfg-prompt"
              className="text-[11px] uppercase tracking-wider text-[color:var(--text-dim)] block mb-1"
            >
              {s.prompt}
            </label>
            <textarea
              id="dfg-prompt"
              name="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={s.promptPh}
              rows={4}
              className="w-full bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded p-2 text-sm outline-none resize-none placeholder:text-[color:var(--text-dim)] focus:border-[color:var(--text-mute)]"
            />
          </div>

          {/* Quality + Generate */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="dfg-quality" className="text-[color:var(--text-mute)]">
                {s.quality}
              </label>
              <select
                id="dfg-quality"
                name="quality"
                aria-label={s.quality}
                value={quality}
                onChange={(e) => setQuality(e.target.value as EditQuality)}
                className="bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded px-2 py-1 outline-none flex-1"
              >
                <option value="low">{s.qualityLow} (~$0.01)</option>
                <option value="medium">{s.qualityMed} (~$0.04)</option>
                <option value="high">{s.qualityHigh} (~$0.17)</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onGenerate}
              disabled={busy}
              className="w-full bg-[color:var(--accent)] text-[color:var(--accent-ink)] font-semibold py-2 rounded disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-110"
            >
              {busy ? s.generating : s.generate}
            </button>
          </div>

          {error && (
            <div className="text-xs text-[color:var(--danger)] bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded p-2 leading-relaxed">
              {error}
            </div>
          )}

          {/* Examples */}
          <div className="pt-3 mt-1 border-t border-[color:var(--border)]">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[color:var(--text-dim)] mb-2">
              <span>
                {s.examples} <span className="text-[color:var(--text-dim)] normal-case tracking-normal">· {savedCount}/{history.length}</span>
              </span>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllOverlays}
                  className="text-[color:var(--danger)] hover:brightness-110 normal-case tracking-normal"
                >
                  {s.clearAll}
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="text-[11px] text-[color:var(--text-dim)] leading-relaxed">
                {lang === "zh"
                  ? "生成的样本会出现在这里。鼠标移到任一项可临时显示该次的原始影像。"
                  : "Generated examples appear here. Hover any item to temporarily reveal the original imagery underneath."}
              </p>
            ) : null}
            <ul className="space-y-1.5">
              {history.map((h) => (
                <li
                  key={h.id}
                  onMouseEnter={() => {
                    h.overlay.setOpacity(0);
                    setHoverHighlight(h.shape);
                  }}
                  onMouseLeave={() => {
                    h.overlay.setOpacity(1);
                    setHoverHighlight(null);
                  }}
                  className="bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded p-2 text-xs flex gap-2 hover:border-[color:var(--text-dim)]"
                >
                  <img
                    src={h.resultUrl}
                    alt=""
                    className="w-12 h-12 object-cover rounded shrink-0 cursor-pointer border border-[color:var(--border)]"
                    onClick={() => map && focusOnSelection(map, h.bounds)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="truncate text-[color:var(--text)]">{h.prompt}</div>
                    <div className="text-[color:var(--text-dim)]">
                      {h.shape.kind === "polygon" ? s.poly_label : s.rect_label} ·{" "}
                      {new Date(h.createdAt).toLocaleTimeString()}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[color:var(--text-mute)]">
                      <a
                        href={h.resultUrl}
                        download={`deepfake-geo-${h.id.slice(0, 8)}.png`}
                        className="hover:text-[color:var(--text)]"
                      >
                        {s.download}
                      </a>
                      {!h.saved ? (
                        <button
                          type="button"
                          onClick={() => saveExample(h)}
                          className="hover:text-[color:var(--text)]"
                        >
                          {s.save}
                        </button>
                      ) : (
                        <span className="text-[color:var(--text-dim)]">{s.saved_label}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteExample(h)}
                        className="hover:text-[color:var(--danger)]"
                      >
                        {s.delete}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Panel footer: lab mark + status dot + cite + settings */}
        <footer className="flex items-center gap-2 px-4 py-2.5 border-t border-[color:var(--border)] text-[11px]">
          <img
            src={`${import.meta.env.BASE_URL}hgis-logo.svg`}
            alt="HGIS Lab"
            className="h-5 w-auto opacity-80"
          />
          <span
            title={hasKey ? s.keySet : s.keyMissing}
            aria-label={hasKey ? s.keySet : s.keyMissing}
            className={`w-1.5 h-1.5 rounded-full ${
              hasKey ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setShowCite(true)}
            className="text-[color:var(--text-mute)] hover:text-[color:var(--text)]"
          >
            {s.cite}
          </button>
          <span className="text-[color:var(--text-dim)]">·</span>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="text-[color:var(--text-mute)] hover:text-[color:var(--text)]"
          >
            {s.settings}
          </button>
        </footer>
      </aside>

      {/* SETTINGS modal */}
      {showSettings && (
        <Modal onClose={() => setShowSettings(false)} title={s.settings}>
          <label
            htmlFor="dfg-apikey"
            className="text-[11px] uppercase tracking-wider text-[color:var(--text-dim)] block mb-1"
          >
            {s.apiKey}
          </label>
          <div className="flex gap-2 mb-3 p-2.5 rounded border border-[color:var(--border)] bg-[color:var(--surface-2)]">
            <svg
              className="w-3.5 h-3.5 mt-0.5 text-[color:var(--accent)] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0110 0v4" />
            </svg>
            <p className="text-[11px] text-[color:var(--text-mute)] leading-snug">
              {s.apiKeyHelp}
            </p>
          </div>
          <input
            id="dfg-apikey"
            name="openai-api-key"
            type="password"
            autoComplete="off"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder={hasKey ? s.apiKeyPhSet : s.apiKeyPh}
            className="w-full bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded px-3 py-2 text-sm outline-none mb-3 font-mono focus:border-[color:var(--text-mute)]"
          />

          <div className="flex items-center justify-between mb-1">
            <label
              htmlFor="dfg-model"
              className="text-[11px] uppercase tracking-wider text-[color:var(--text-dim)]"
            >
              {s.model}
            </label>
            <button
              type="button"
              disabled={listingModels || (!getApiKey() && !keyInput.trim())}
              onClick={async () => {
                const k = keyInput.trim() || getApiKey();
                if (!k) return;
                setListingModels(true);
                setError(null);
                try {
                  const list = await listImageModels(k);
                  setAvailableModels(list);
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setListingModels(false);
                }
              }}
              className="text-xs text-[color:var(--text-mute)] hover:text-[color:var(--text)] disabled:opacity-40"
            >
              {listingModels ? s.listChecking : s.listModels}
            </button>
          </div>
          <input
            id="dfg-model"
            name="model"
            type="text"
            autoComplete="off"
            value={modelInput}
            onChange={(e) => setModelInput(e.target.value)}
            placeholder="gpt-image-1"
            className="w-full bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded px-3 py-2 text-sm outline-none mb-2 font-mono focus:border-[color:var(--text-mute)]"
          />
          {availableModels && (
            <div className="mb-3 bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded p-2 max-h-40 overflow-auto">
              {availableModels.length === 0 ? (
                <div className="text-xs text-[color:var(--text-dim)]">—</div>
              ) : (
                <ul className="text-xs space-y-1">
                  {availableModels.map((m) => (
                    <li key={m}>
                      <button
                        type="button"
                        onClick={() => setModelInput(m)}
                        className="text-left w-full font-mono text-[color:var(--text-mute)] hover:text-[color:var(--text)] truncate"
                      >
                        {m}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                if (keyInput.trim()) {
                  setApiKey(keyInput.trim());
                  setHasKey(true);
                  setKeyInput("");
                }
                if (modelInput.trim()) setModel(modelInput.trim());
                setShowSettings(false);
                setError(null);
              }}
              className="flex-1 bg-[color:var(--accent)] text-[color:var(--accent-ink)] font-semibold py-2 rounded hover:brightness-110"
            >
              {s.saveBtn}
            </button>
            {hasKey && (
              <button
                type="button"
                onClick={() => {
                  clearApiKey();
                  setHasKey(false);
                }}
                className="px-3 py-2 rounded bg-[color:var(--surface-2)] border border-[color:var(--border)] hover:border-[color:var(--text-dim)] text-sm"
              >
                {s.clearBtn}
              </button>
            )}
          </div>

          {/* Promote local saves to system bundle */}
          <div className="mt-4 pt-3 border-t border-[color:var(--border)]">
            <label className="text-[11px] uppercase tracking-wider text-[color:var(--text-dim)] block mb-1">
              {s.exportBundle}
            </label>
            <p className="text-[11px] text-[color:var(--text-dim)] mb-2 leading-snug">
              {s.exportBundleHelp}
            </p>
            <button
              type="button"
              onClick={() => {
                const bundle = exportLocalExamplesAsBundle();
                if (bundle.count === 0) {
                  setError(s.exportBundleEmpty);
                  return;
                }
                downloadBundle(bundle.json);
              }}
              className="w-full bg-[color:var(--surface-2)] border border-[color:var(--border)] hover:border-[color:var(--text-dim)] py-2 rounded text-sm text-[color:var(--text)]"
            >
              {s.exportBundle} ({savedCount})
            </button>
          </div>
        </Modal>
      )}

      {/* CITE modal */}
      {showCite && (
        <Modal onClose={() => setShowCite(false)} title={s.cite}>
          <div className="text-[11px] text-[color:var(--text-dim)] mb-3">
            {s.copyrightLine(YEAR)}
          </div>
          <CitationBlock label={s.citeSoftwareLabel} text={APA_SOFTWARE} copyLabel={s.copy} />
          <div className="h-3" />
          <CitationBlock label={s.citePaperLabel} text={APA_PAPER} copyLabel={s.copy} />
        </Modal>
      )}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[1900] bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="max-w-md w-full surface rounded-md p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[color:var(--text-mute)] hover:text-[color:var(--text)]"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CitationBlock({
  label,
  text,
  copyLabel,
}: {
  label: string;
  text: string;
  copyLabel: string;
}) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-[color:var(--text-dim)] mb-1">
        {label}
      </div>
      <p className="bg-[color:var(--surface-2)] border border-[color:var(--border)] rounded p-3 font-mono text-[11px] leading-relaxed text-[color:var(--text)]">
        {text}
      </p>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(text)}
        className="text-xs text-[color:var(--text-mute)] hover:text-[color:var(--text)] mt-1"
      >
        {copyLabel}
      </button>
    </div>
  );
}
