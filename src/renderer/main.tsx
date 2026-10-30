import { initializeAuth } from "@/features/auth";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { Providers } from "@/app/providers";
import { router } from "@/app/router";
import "@/styles/index.css";

// Thanh phản hồi dev agentation. Bật khi: đang DEV VÀ không tắt qua cờ
// VITE_AGENTATION="false" (cùng kiểu opt-out với VITE_USE_MSW). Nạp ĐỘNG để
// KHÔNG lọt vào bản đóng gói phòng thi: import.meta.env.DEV được thay tĩnh khi
// build prod → nhánh này thành dead code và bị loại khỏi bundle. Dùng
// import.meta.env (không phải process.env) vì renderer Vite không có `process`,
// và chỉ biến tiền tố VITE_ mới lộ ra renderer.
const agentationEnabled =
  import.meta.env.DEV && import.meta.env.VITE_AGENTATION !== "false";
const DevFeedbackToolbar = agentationEnabled
  ? lazy(() => import("agentation").then((m) => ({ default: m.Agentation })))
  : null;

// Thanh lùi / tiến / omnibox để debug điều hướng (cửa sổ Electron không có thanh
// địa chỉ). Cùng kiểu cổng DEV + opt-out VITE_DEV_NAV="false" như trên.
const devNavEnabled =
  import.meta.env.DEV && import.meta.env.VITE_DEV_NAV !== "false";
const DevNavBar = devNavEnabled
  ? lazy(() => import("@/app/dev/DevNavBar").then((m) => ({ default: m.DevNavBar })))
  : null;

async function enableMocking() {
  // MSW chỉ chạy trong dev (service worker cần http origin — bản file:// không dùng).
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MSW === "false") return;
  const { worker } = await import("@/mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass" });
}

const root = createRoot(document.getElementById("root")!);
async function bootstrap(): Promise<void> {
 try {
  await initializeAuth();
  await enableMocking();
  root.render(
    <StrictMode>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
      {DevNavBar ? (
        <Suspense fallback={null}>
          <DevNavBar />
        </Suspense>
      ) : null}
      {DevFeedbackToolbar ? (
        <Suspense fallback={null}>
          <DevFeedbackToolbar endpoint="http://localhost:4747" />
        </Suspense>
      ) : null}
    </StrictMode>,
  );
 } catch {
  root.render(<main className="p-6"><h1>Unable to initialize secure sign-in</h1><p role="alert">Secure storage could not be opened. Please retry.</p><button onClick={() => void bootstrap()}>Retry</button></main>);
 }
}
void bootstrap();
