import { clearSavedSignIn, initializeAuth } from "@/features/auth";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { Providers } from "@/app/providers";
import { router } from "@/app/router";
import { boot } from "@/strings";
import { setLocale } from "@/shared/strings/catalog";
import { localeStore } from "@/lib/i18n/localeStore";
import "@/styles/index.css";

// Thanh phản hồi dev agentation. Bật khi: đang DEV VÀ không tắt qua cờ
// VITE_AGENTATION="false". Nạp ĐỘNG để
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

// The saved language, before anything renders: the sign-in recovery below is drawn outside <Providers>.
setLocale(localeStore.getState().locale);

const root = createRoot(document.getElementById("root")!);
async function bootstrap(): Promise<void> {
 try {
  await initializeAuth();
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
  renderSignInRecovery();
 }
}
function renderSignInRecovery(clearFailed = false): void {
  root.render(<main className="space-y-4 p-6">
    <h1 className="text-3xl/snug font-medium">{boot.title}</h1>
    <p role="alert" className="max-w-prose">{clearFailed ? boot.clearFailed : boot.storageFailed}</p>
    <div className="flex gap-4">
      <button onClick={() => void bootstrap()}>{boot.retry}</button>
      <button onClick={() => {
        void clearSavedSignIn().then(bootstrap, () => renderSignInRecovery(true));
      }}>{boot.clear}</button>
    </div>
  </main>);
}
void bootstrap();
