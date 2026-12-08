import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { useShiftImage } from "./useShiftImage";

const created = vi.fn(() => "blob:shift-image");
const revoked = vi.fn();
vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked }));

describe("useShiftImage", () => {
  afterEach(() => { created.mockClear(); revoked.mockClear(); });

  it("shows main's image as an object URL and frees it when the schedule goes away", async () => {
    const load = vi.fn(async () => new Blob(["PNG"], { type: "image/png" }));
    const { result, rerender } = renderHook(({ id }) => useShiftImage(id, load), { initialProps: { id: "schedule-1" as string | undefined } });
    await waitFor(() => expect(result.current).toBe("blob:shift-image"));
    rerender({ id: undefined });
    expect(result.current).toBeUndefined();
    expect(revoked).toHaveBeenCalledWith("blob:shift-image");
  });

  it("keeps the placeholder when there is no image or no admitted schedule", async () => {
    const load = vi.fn(async () => null);
    const { result } = renderHook(() => useShiftImage("schedule-1", load));
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(result.current).toBeUndefined();
    renderHook(() => useShiftImage(undefined, load));
    expect(load).toHaveBeenCalledTimes(1);
    expect(created).not.toHaveBeenCalled();
  });
});
