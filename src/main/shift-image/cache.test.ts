import { describe, expect, it, vi } from "vitest";
import { createShiftImageCache } from "./cache";

const SCHEDULE = "5a4c3b2a-1d0e-4f9a-8b7c-6d5e4f3a2b1c";
const link = (version = 1, name = "shift.png") =>
  ({ url: `https://bucket.example/imgs/${name}?v=${version}`, expiresAt: new Date(Date.now() + 600_000).toISOString() });
const image = (bytes = "PNG", type = "image/png") => new Response(new TextEncoder().encode(bytes), { headers: { "content-type": type } });

describe("shift image cache", () => {
  it("downloads once and serves the same image to every caller", async () => {
    const read = vi.fn(async () => link());
    const download = vi.fn(async () => image());
    const cache = createShiftImageCache({ read, download });
    const [first, second] = await Promise.all([cache.get(SCHEDULE), cache.get(SCHEDULE.toUpperCase())]);
    expect(first?.type).toBe("image/png");
    expect(new TextDecoder().decode(first?.bytes)).toBe("PNG");
    expect(second).toBe(first);
    expect(await cache.get(SCHEDULE)).toBe(first);
    expect(read).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("is nothing when the shift has no image, and asks again next time", async () => {
    const read = vi.fn(async () => { throw new Error("404"); });
    const download = vi.fn();
    const cache = createShiftImageCache({ read, download });
    expect(await cache.get(SCHEDULE)).toBeNull();
    expect(await cache.get(SCHEDULE)).toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
    expect(download).not.toHaveBeenCalled();
  });

  it("reads a fresh link once when storage refuses the signature", async () => {
    let version = 0;
    const read = vi.fn(async () => link(++version));
    const download = vi.fn(async (url: string) => url.endsWith("v=1") ? new Response(null, { status: 403 }) : image());
    const cache = createShiftImageCache({ read, download });
    expect(await cache.get(SCHEDULE)).toMatchObject({ type: "image/png" });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("takes the type from the extension when storage answers a generic one", async () => {
    const cache = createShiftImageCache({ read: async () => link(1, "shift.JPG"), download: async () => image("JPG", "binary/octet-stream") });
    expect(await cache.get(SCHEDULE)).toMatchObject({ type: "image/jpeg" });
  });

  it("refuses SVG, oversized images, and plain HTTP links outside the development hosts", async () => {
    expect(await createShiftImageCache({ read: async () => link(1, "x.svg"), download: async () => image("<svg/>", "image/svg+xml") }).get(SCHEDULE)).toBeNull();
    expect(await createShiftImageCache({ read: async () => link(), download: async () => image("12345"), maxBytes: 4 }).get(SCHEDULE)).toBeNull();
    const download = vi.fn(async () => image());
    const http = { url: "http://127.0.0.1:4000/media/shift.png", expiresAt: new Date().toISOString() };
    expect(await createShiftImageCache({ read: async () => http, download }).get(SCHEDULE)).toBeNull();
    expect(download).not.toHaveBeenCalled();
    expect(await createShiftImageCache({ read: async () => http, download, httpHosts: ["127.0.0.1:4000"] }).get(SCHEDULE)).not.toBeNull();
  });

  it("drops the image and stops the download on clear", async () => {
    let release!: () => void;
    const download = vi.fn((_url: string, signal: AbortSignal) => new Promise<Response>((resolve, reject) => {
      release = () => resolve(image());
      signal.addEventListener("abort", () => reject(new Error("aborted")));
    }));
    const cache = createShiftImageCache({ read: async () => link(), download });
    const pending = cache.get(SCHEDULE);
    await vi.waitFor(() => expect(download).toHaveBeenCalled());
    cache.clear();
    release();
    expect(await pending).toBeNull();
  });
});
