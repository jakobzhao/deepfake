export type EditQuality = "low" | "medium" | "high";

export interface EditParams {
  apiKey: string;
  model: string;
  imagePng: Blob;
  maskPng: Blob;
  prompt: string;
  size?: "1024x1024" | "1536x1024" | "1024x1536";
  quality?: EditQuality;
}

export interface EditResult {
  pngBlob: Blob;
  fullPrompt: string;
}

/**
 * Wrap the user's edit instruction so the model treats the canvas as
 * remote-sensing imagery rather than an illustration. Without this prefix
 * gpt-image-1 drifts toward painterly/3D output.
 */
export function buildSatellitePrompt(userPrompt: string): string {
  return [
    "This is a high-resolution overhead satellite / aerial remote-sensing photograph.",
    "Edit ONLY the masked (transparent) region. Apply this change inside the mask:",
    `"${userPrompt.trim()}"`,
    "",
    "Hard requirements for the output:",
    "- The result MUST remain a photorealistic top-down satellite image — same orthographic nadir perspective, same sun angle and shadow direction, same atmospheric tone, same ground sampling distance and pixel grain as the surrounding unmasked pixels.",
    "- Match the spectral palette and texture of the surrounding satellite imagery exactly so the edit reads as one continuous photograph.",
    "- Seamlessly blend the boundary of the edit into the surrounding terrain — no visible seam, no halo, no vignette.",
    "- Do NOT change camera angle. Do NOT add 3D perspective, illustrations, labels, icons, text, watermarks, or stylization. Do NOT introduce a tilt-shift or oblique view.",
    "- Preserve any natural or built features that cross the mask boundary (roads, rivers, coastlines, field edges) so they continue plausibly.",
  ].join("\n");
}

export async function editImage(params: EditParams): Promise<EditResult> {
  const fullPrompt = buildSatellitePrompt(params.prompt);
  const form = new FormData();
  form.append("model", params.model);
  form.append("image", params.imagePng, "context.png");
  form.append("mask", params.maskPng, "mask.png");
  form.append("prompt", fullPrompt);
  form.append("size", params.size ?? "1024x1024");
  form.append("quality", params.quality ?? "high");
  form.append("n", "1");

  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${params.apiKey}` },
    body: form,
  });

  if (!res.ok) {
    const detail = await (async () => {
      try {
      const j = await res.json();
        return j?.error?.message ?? JSON.stringify(j);
      } catch {
        return res.text();
      }
    })();
    throw new Error(`OpenAI ${res.status}: ${detail}`);
  }

  const json = (await res.json()) as { data: { b64_json: string }[] };
  const b64 = json.data[0]?.b64_json;
  if (!b64) throw new Error("OpenAI returned no image data");

  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return { pngBlob: new Blob([bytes], { type: "image/png" }), fullPrompt };
}

/**
 * Fetch the model list available to this API key. Used by Settings so the
 * user can see what they actually have access to, since model naming changes.
 */
export async function listImageModels(apiKey: string): Promise<string[]> {
  const res = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (!res.ok) {
    const detail = await (async () => {
      try {
        const j = await res.json();
        return j?.error?.message ?? JSON.stringify(j);
      } catch {
        return res.text();
      }
    })();
    throw new Error(`OpenAI ${res.status}: ${detail}`);
  }
  const json = (await res.json()) as { data: { id: string }[] };
  return json.data
    .map((m) => m.id)
    .filter((id) => /image|dall/i.test(id))
    .sort();
}
