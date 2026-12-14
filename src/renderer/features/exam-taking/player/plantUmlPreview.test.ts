import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { PlantUmlApi } from "@shared/contracts/plantuml";
import { createMainPlantUmlRenderer, usePlantUmlRenderer } from "./plantUmlPreview";

const api = (overrides: Partial<PlantUmlApi> = {}): PlantUmlApi => ({
  enabled: vi.fn(async () => true),
  render: vi.fn(async () => ({ status: "ok" as const, svg: "<svg/>" })),
  ...overrides,
});

describe("createMainPlantUmlRenderer", () => {
  it("hands main the source only and returns the SVG as an image blob", async () => {
    const bridge = api();
    const result = await createMainPlantUmlRenderer(bridge)("A -> B", new AbortController().signal);
    expect(bridge.render).toHaveBeenCalledWith({ source: "A -> B" });
    expect(result.status).toBe("ok");
    if (result.status === "ok") {
      expect(result.svg.type).toBe("image/svg+xml");
      expect(result.svg.size).toBe("<svg/>".length);
    }
  });

  it("passes syntax errors through and renders the same source once", async () => {
    const bridge = api({ render: vi.fn(async () => ({ status: "error" as const, line: 2, message: "Syntax Error?" })) });
    const render = createMainPlantUmlRenderer(bridge);
    const signal = new AbortController().signal;
    await expect(render("bad", signal)).resolves.toEqual({ status: "error", line: 2, message: "Syntax Error?" });
    await render("bad", signal);
    expect(bridge.render).toHaveBeenCalledOnce();
  });

  it("rejects with an AbortError when aborted mid-render", async () => {
    const bridge = api({ render: () => new Promise(() => {}) });
    const controller = new AbortController();
    const pending = createMainPlantUmlRenderer(bridge)("A -> B", controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("usePlantUmlRenderer", () => {
  it("offers a renderer only when main has a PlantUML server", async () => {
    const on = renderHook(() => usePlantUmlRenderer(api()));
    await waitFor(() => expect(on.result.current).toBeTypeOf("function"));

    const offApi = api({ enabled: vi.fn(async () => false) });
    const off = renderHook(() => usePlantUmlRenderer(offApi));
    await waitFor(() => expect(offApi.enabled).toHaveBeenCalled());
    expect(off.result.current).toBeUndefined();

    expect(renderHook(() => usePlantUmlRenderer(undefined)).result.current).toBeUndefined();
  });
});
