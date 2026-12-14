import { SHIFT_IMAGE_TYPES, shiftImageLinkSchema } from "@shared/contracts/shift-image";

/** The downloaded image, held in memory only. */
export interface ShiftImage { type: string; bytes: Uint8Array }

export interface ShiftImagePorts {
  /** Main's own authenticated read of the schedule's shift-image link; each read signs a fresh link. */
  read(scheduleId: string, signal: AbortSignal): Promise<unknown>;
  /** Fetches the signed storage link. Never sends the sign-in. */
  download(url: string, signal: AbortSignal): Promise<Response>;
  maxBytes?: number;
  /** Development only: hosts (`host` or `host:port`) whose image may come over plain HTTP. Empty when packaged. */
  httpHosts?: readonly string[];
  log?: (...parts: unknown[]) => void;
}

const EXTENSIONS: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

function contentType(response: Response, url: string): string | null {
  const declared = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const extension = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname)?.[1]?.toLowerCase();
  // Storage may answer a generic binary type; the object key's extension then says what it is.
  const type = declared?.startsWith("image/") ? declared : extension ? EXTENSIONS[extension] : undefined;
  return type && (SHIFT_IMAGE_TYPES as readonly string[]).includes(type) ? type : null;
}

/**
 * The shift image of one admitted schedule, downloaded once into memory. A download the storage host refuses is
 * answered by reading a fresh link and trying once more. A schedule without an image (404) is not retried until asked
 * again. Nothing is written to disk.
 */
export function createShiftImageCache(ports: ShiftImagePorts) {
  const maxBytes = ports.maxBytes ?? 5 * 1024 * 1024;
  const httpHosts = ports.httpHosts ?? [];
  const allowedLink = (value: string) => {
    const url = new URL(value);
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && (httpHosts.includes(url.hostname) || httpHosts.includes(`${url.hostname}:${url.port || "80"}`));
  };
  let current: { scheduleId: string; controller: AbortController; image: Promise<ShiftImage | null> } | null = null;

  async function fetchImage(scheduleId: string, signal: AbortSignal): Promise<ShiftImage | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) return null;
      let url: string;
      try { url = shiftImageLinkSchema.parse(await ports.read(scheduleId, signal)).url; }
      catch (error) { ports.log?.("no link for", scheduleId, error); return null; }
      if (!allowedLink(url)) { ports.log?.("link not allowed", url); return null; }
      try {
        const response = await ports.download(url, signal);
        ports.log?.("download", scheduleId, response.status);
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          if (attempt === 0 && response.status >= 400 && response.status < 500) continue;
          return null;
        }
        const type = contentType(response, url);
        const declared = Number(response.headers.get("content-length"));
        if (!type || declared > maxBytes) { await response.body?.cancel().catch(() => {}); ports.log?.("refused", type, declared); return null; }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!bytes.byteLength || bytes.byteLength > maxBytes || signal.aborted) return null;
        return { type, bytes };
      } catch (error) {
        ports.log?.("download failed", scheduleId, error);
        if (signal.aborted) return null;
        if (attempt === 0) continue;
        return null;
      }
    }
    return null;
  }

  return {
    /** The schedule's image; the first call starts the download and later calls share it. */
    get(scheduleId: string): Promise<ShiftImage | null> {
      const id = scheduleId.toLowerCase();
      if (current?.scheduleId === id) return current.image;
      this.clear();
      const controller = new AbortController();
      const session = { scheduleId: id, controller, image: fetchImage(id, controller.signal) };
      current = session;
      // A failure is not remembered, so asking again tries again.
      void session.image.then(image => { if (!image && current === session) current = null; });
      return session.image;
    },
    /** Drops the image and stops its download. */
    clear(): void {
      current?.controller.abort();
      current = null;
    },
  };
}
export type ShiftImageCache = ReturnType<typeof createShiftImageCache>;
