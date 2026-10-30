import { tokenStore } from "@/lib/auth/tokenStore";
import type { SocketConnector } from "./enrollmentEvents";

/**
 * URL socket của một ca thi. Trình duyệt không gắn được header Authorization cho
 * WebSocket, nên token đi theo query (backend cần chấp nhận cách này — plan §3).
 * Bản đóng gói chạy từ file:// không có host → bắt buộc đặt VITE_WS_URL.
 */
export async function enrollmentSocketUrl(enrollmentId: string): Promise<string> {
  const base: string =
    import.meta.env.VITE_WS_URL ??
    `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
  const token = await tokenStore.get();
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${base}/enrollments/${encodeURIComponent(enrollmentId)}${query}`;
}

export function createBrowserSocketConnector(
  url: (enrollmentId: string) => string | Promise<string> = enrollmentSocketUrl,
): SocketConnector {
  return {
    connect(enrollmentId, { onOpen, onMessage, onClose }) {
      let closedByUs = false;
      let socket: WebSocket | undefined;
      void Promise.resolve().then(() => url(enrollmentId)).then((resolvedUrl) => {
        if (closedByUs) return;
        socket = new WebSocket(resolvedUrl);
        socket.addEventListener("open", onOpen);
        socket.addEventListener("message", (event) => onMessage(event.data));
        socket.addEventListener("close", () => { if (!closedByUs) onClose(); });
      }).catch(() => { if (!closedByUs) onClose(); });
      return () => {
        closedByUs = true;
        socket?.close();
      };
    },
  };
}
