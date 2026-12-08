import type { ShiftImageApi } from "@shared/contracts/shift-image";

/**
 * The admitted schedule's shift image, as main downloaded it, or `null` when there is none, main cannot hand it over,
 * or the app runs without the desktop bridge. The exam window never reaches the storage host itself.
 */
export async function loadShiftImage(api: ShiftImageApi | undefined = window.learnable?.shiftImage): Promise<Blob | null> {
  if (!api) return null;
  try {
    const result = await api.get();
    return result.ok ? new Blob([result.bytes], { type: result.type }) : null;
  } catch { return null; }
}
