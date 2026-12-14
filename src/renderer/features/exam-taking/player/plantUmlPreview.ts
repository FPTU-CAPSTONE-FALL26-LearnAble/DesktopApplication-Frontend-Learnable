import { useEffect, useState } from "react";
import { MAX_PLANTUML_SOURCE, type PlantUmlApi } from "@shared/contracts/plantuml";
import { cachedPlantUmlRenderer, type PlantUmlRenderer } from "@/shared/ui/patterns/exam/plantUmlRender";

/**
 * The exam's PlantUML renderer: main draws the diagram on the configured server and hands back the SVG text, shown as
 * an image. An abort only drops the answer (the IPC call itself cannot be cancelled).
 */
export function createMainPlantUmlRenderer(api: PlantUmlApi): PlantUmlRenderer {
  return cachedPlantUmlRenderer(async (source, signal) => {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (!source.trim() || source.length > MAX_PLANTUML_SOURCE) return { status: "unavailable" };
    const result = await Promise.race([
      api.render({ source }),
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })),
    ]);
    if (result.status === "ok") return { status: "ok", svg: new Blob([result.svg], { type: "image/svg+xml" }) };
    return result;
  });
}

/**
 * The renderer to pass to the player, or undefined (no preview) when main has no PlantUML server configured or there
 * is no desktop bridge.
 */
export function usePlantUmlRenderer(api: PlantUmlApi | undefined = window.learnable?.plantUml): PlantUmlRenderer | undefined {
  const [renderer, setRenderer] = useState<PlantUmlRenderer>();
  useEffect(() => {
    if (!api) return;
    let live = true;
    api.enabled().then(on => { if (live && on) setRenderer(() => createMainPlantUmlRenderer(api)); }, () => {});
    return () => { live = false; };
  }, [api]);
  return renderer;
}
