import type { Bounds, LngLat } from "./geo";
import { lngLatToWorldPx, worldPxToLngLat } from "./geo";
import type { MapLike } from "./mapAdapter";

const TILE_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;

const TILE_SIZE = 256;
const MASK_FEATHER_PX = 12;

// gpt-image-1 / gpt-image-2 supported edit sizes.
const SIZES: Array<{ w: number; h: number }> = [
  { w: 1024, h: 1024 },
  { w: 1536, h: 1024 },
  { w: 1024, h: 1536 },
];

export interface CaptureResult {
  contextPng: Blob;
  maskPng: Blob;
  contextBounds: Bounds;
  selectionPxInContext: { x: number; y: number; w: number; h: number };
  outputSize: { w: number; h: number };
}

export type CaptureSelection =
  | { kind: "rectangle"; bounds: Bounds }
  | { kind: "polygon"; points: LngLat[]; bounds: Bounds };

function loadTile(z: number, x: number, y: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`tile ${z}/${x}/${y} failed`));
    img.src = TILE_URL(z, x, y);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      "image/png",
    );
  });
}

/**
 * Capture the user's current map viewport as the model's context, and build a
 * mask whose transparent region is the user's selection within that viewport.
 * The output's aspect ratio is matched to one of the OpenAI-supported edit
 * sizes by cropping the viewport's longer dimension symmetrically — so the
 * model sees the largest contiguous chunk of what the user actually sees,
 * with no letterbox.
 */
export async function captureContextAndMask(
  selection: CaptureSelection,
  baseMap: MapLike,
): Promise<CaptureResult> {
  const view = baseMap.getViewBounds();
  const viewSize = baseMap.getSize();
  const zoom = Math.round(baseMap.getZoom());
  const viewportAspect = viewSize.w / viewSize.h;

  // Pick the supported output size whose aspect is closest to the viewport's.
  const outputSize = SIZES.reduce((best, s) => {
    const da = Math.abs(s.w / s.h - viewportAspect);
    const db = Math.abs(best.w / best.h - viewportAspect);
    return da < db ? s : best;
  });
  const outAspect = outputSize.w / outputSize.h;

  // Project viewport corners into world pixel space at current zoom.
  const vNwPx = lngLatToWorldPx(view.west, view.north, zoom);
  const vSePx = lngLatToWorldPx(view.east, view.south, zoom);
  const vPxW = vSePx.x - vNwPx.x;
  const vPxH = vSePx.y - vNwPx.y;

  // Largest centered sub-rectangle of the viewport that matches outAspect.
  let ctxPxW: number;
  let ctxPxH: number;
  if (vPxW / vPxH > outAspect) {
    ctxPxH = vPxH;
    ctxPxW = ctxPxH * outAspect;
  } else {
    ctxPxW = vPxW;
    ctxPxH = ctxPxW / outAspect;
  }
  const ctxPxX = vNwPx.x + (vPxW - ctxPxW) / 2;
  const ctxPxY = vNwPx.y + (vPxH - ctxPxH) / 2;

  const ctxNw = worldPxToLngLat(ctxPxX, ctxPxY, zoom);
  const ctxSe = worldPxToLngLat(ctxPxX + ctxPxW, ctxPxY + ctxPxH, zoom);
  const contextBounds: Bounds = {
    west: ctxNw.lng,
    east: ctxSe.lng,
    north: ctxNw.lat,
    south: ctxSe.lat,
  };

  // Tile range covering the context in the global tile grid at this zoom.
  const tileX0 = Math.floor(ctxPxX / TILE_SIZE);
  const tileY0 = Math.floor(ctxPxY / TILE_SIZE);
  const tileX1 = Math.floor((ctxPxX + ctxPxW - 1) / TILE_SIZE);
  const tileY1 = Math.floor((ctxPxY + ctxPxH - 1) / TILE_SIZE);

  const stitchW = (tileX1 - tileX0 + 1) * TILE_SIZE;
  const stitchH = (tileY1 - tileY0 + 1) * TILE_SIZE;
  const stitch = document.createElement("canvas");
  stitch.width = stitchW;
  stitch.height = stitchH;
  const sctx = stitch.getContext("2d");
  if (!sctx) throw new Error("no 2d context");

  const tilePromises: Promise<void>[] = [];
  for (let tx = tileX0; tx <= tileX1; tx++) {
    for (let ty = tileY0; ty <= tileY1; ty++) {
      tilePromises.push(
        loadTile(zoom, tx, ty).then((img) => {
          sctx.drawImage(
            img,
            (tx - tileX0) * TILE_SIZE,
            (ty - tileY0) * TILE_SIZE,
          );
        }),
      );
    }
  }
  await Promise.all(tilePromises);

  // Crop the stitched canvas to the context rectangle, then resize to output.
  const out = document.createElement("canvas");
  out.width = outputSize.w;
  out.height = outputSize.h;
  const octx = out.getContext("2d");
  if (!octx) throw new Error("no 2d context");
  octx.imageSmoothingQuality = "high";
  octx.drawImage(
    stitch,
    ctxPxX - tileX0 * TILE_SIZE,
    ctxPxY - tileY0 * TILE_SIZE,
    ctxPxW,
    ctxPxH,
    0,
    0,
    outputSize.w,
    outputSize.h,
  );

  // Selection rectangle in output pixel coords.
  const selB = selection.bounds;
  const selNwPt = lngLatToWorldPx(selB.west, selB.north, zoom);
  const selSePt = lngLatToWorldPx(selB.east, selB.south, zoom);
  const scaleX = outputSize.w / ctxPxW;
  const scaleY = outputSize.h / ctxPxH;
  const rawX = (selNwPt.x - ctxPxX) * scaleX;
  const rawY = (selNwPt.y - ctxPxY) * scaleY;
  const rawW = (selSePt.x - selNwPt.x) * scaleX;
  const rawH = (selSePt.y - selNwPt.y) * scaleY;
  const x0 = Math.max(0, Math.round(rawX));
  const y0 = Math.max(0, Math.round(rawY));
  const x1 = Math.min(outputSize.w, Math.round(rawX + rawW));
  const y1 = Math.min(outputSize.h, Math.round(rawY + rawH));
  const selPx = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };

  // Mask: opaque everywhere; transparent (alpha=0) inside the selection,
  // with a feathered edge so the model blends the boundary smoothly.
  const mask = document.createElement("canvas");
  mask.width = outputSize.w;
  mask.height = outputSize.h;
  const mctx = mask.getContext("2d");
  if (!mctx) throw new Error("no 2d context");
  mctx.fillStyle = "#ffffff";
  mctx.fillRect(0, 0, outputSize.w, outputSize.h);
  mctx.save();
  mctx.filter = `blur(${MASK_FEATHER_PX}px)`;
  mctx.globalCompositeOperation = "destination-out";
  mctx.fillStyle = "#000";
  if (selection.kind === "polygon") {
    const pts = selection.points.map((latlng) => {
      const pt = lngLatToWorldPx(latlng.lng, latlng.lat, zoom);
      return { x: (pt.x - ctxPxX) * scaleX, y: (pt.y - ctxPxY) * scaleY };
    });
    if (pts.length >= 3) {
      mctx.beginPath();
      mctx.moveTo(pts[0].x, pts[0].y);
      for (const pt of pts.slice(1)) {
        mctx.lineTo(pt.x, pt.y);
      }
      mctx.closePath();
      mctx.fill();
    }
  } else {
    mctx.fillRect(
      selPx.x - MASK_FEATHER_PX,
      selPx.y - MASK_FEATHER_PX,
      selPx.w + MASK_FEATHER_PX * 2,
      selPx.h + MASK_FEATHER_PX * 2,
    );
  }
  mctx.restore();

  const [contextPng, maskPng] = await Promise.all([
    canvasToBlob(out),
    canvasToBlob(mask),
  ]);

  return { contextPng, maskPng, contextBounds, selectionPxInContext: selPx, outputSize };
}

/**
 * Crop the model's result to the selection sub-region (expanded by a feather
 * margin) and fade the alpha at the outer edge so the overlay blends into the
 * underlying tiles instead of showing a hard rectangle seam.
 */
export async function cropResult(
  resultPng: Blob,
  selPx: { x: number; y: number; w: number; h: number },
  outputSize: { w: number; h: number },
): Promise<{ blob: Blob; url: string; expandFracW: number; expandFracH: number }> {
  const url = URL.createObjectURL(resultPng);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error("result image failed to load"));
    im.src = url;
  });

  const sx = img.width / outputSize.w;
  const sy = img.height / outputSize.h;

  const featherPx = MASK_FEATHER_PX * Math.max(sx, sy);
  const cropX = Math.max(0, selPx.x * sx - featherPx);
  const cropY = Math.max(0, selPx.y * sy - featherPx);
  const cropR = Math.min(img.width, (selPx.x + selPx.w) * sx + featherPx);
  const cropB = Math.min(img.height, (selPx.y + selPx.h) * sy + featherPx);
  const cropW = cropR - cropX;
  const cropH = cropB - cropY;

  const c = document.createElement("canvas");
  c.width = Math.round(cropW);
  c.height = Math.round(cropH);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, c.width, c.height);

  const fade = Math.round(featherPx);
  if (fade > 0) {
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const px = data.data;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const dx = Math.min(x, c.width - 1 - x);
        const dy = Math.min(y, c.height - 1 - y);
        const d = Math.min(dx, dy);
        if (d < fade) {
          const a = d / fade;
          const i = (y * c.width + x) * 4 + 3;
          px[i] = Math.round(px[i] * a);
        }
      }
    }
    ctx.putImageData(data, 0, 0);
  }

  URL.revokeObjectURL(url);

  const blob = await canvasToBlob(c);
  const expandFracW = (featherPx / sx) / Math.max(1, selPx.w);
  const expandFracH = (featherPx / sy) / Math.max(1, selPx.h);
  return { blob, url: URL.createObjectURL(blob), expandFracW, expandFracH };
}
