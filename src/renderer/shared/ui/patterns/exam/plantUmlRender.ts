/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
/**
 * Turning PlantUML source into a diagram. The backend stores the source only
 * and never renders it, so each host passes a renderer to the player. The
 * source stays the answer: a failed or missing render never blocks saving.
 */

export type PlantUmlRenderResult =
  /** `svg` is the diagram file; show it as an image, never inline it. */
  | { status: "ok"; svg: Blob }
  /** The source has a syntax error; `line` is 1-based when the renderer knows it. */
  | { status: "error"; line: number | null; message: string }
  /** No renderer could be reached. */
  | { status: "unavailable" };

/** Rejects with an AbortError when `signal` aborts. */
export type PlantUmlRenderer = (
  source: string,
  signal: AbortSignal,
) => Promise<PlantUmlRenderResult>;

/**
 * Renderer backed by a PlantUML server (`plantuml/plantuml-server`), which
 * takes the source as a POST body and answers with SVG. A syntax error comes
 * back as HTTP 400 with the error and its line in `X-PlantUML-Diagram-Error*`
 * headers (the line counts from 0 over the whole text); the server must
 * expose them to the browser (CORS `Access-Control-Expose-Headers`),
 * otherwise the line is unknown.
 */
export function createPlantUmlServerRenderer(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): PlantUmlRenderer {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/svg`;
  return async (source, signal) => {
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "text/plain; charset=utf-8" },
        body: source,
        signal,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      return { status: "unavailable" };
    }
    if (response.ok) return { status: "ok", svg: await response.blob() };
    const message = response.headers.get("X-PlantUML-Diagram-Error");
    const lineHeader = response.headers.get("X-PlantUML-Diagram-Error-Line");
    const line = lineHeader === null || lineHeader.trim() === "" ? NaN : Number(lineHeader);
    if (response.status === 400 || message) {
      return {
        status: "error",
        line: Number.isInteger(line) && line >= 0 ? line + 1 : null,
        message: message?.trim() || "",
      };
    }
    return { status: "unavailable" };
  };
}

/** Remembers the last few results by source, so revisiting a question doesn't render again. */
export function cachedPlantUmlRenderer(
  render: PlantUmlRenderer,
  size = 12,
): PlantUmlRenderer {
  const cache = new Map<string, PlantUmlRenderResult>();
  return async (source, signal) => {
    const hit = cache.get(source);
    if (hit) {
      cache.delete(source);
      cache.set(source, hit);
      return hit;
    }
    const result = await render(source, signal);
    // "unavailable" may pass; try again next time.
    if (result.status !== "unavailable") {
      cache.set(source, result);
      if (cache.size > size) cache.delete(cache.keys().next().value as string);
    }
    return result;
  };
}
