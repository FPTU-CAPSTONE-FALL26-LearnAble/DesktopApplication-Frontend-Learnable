import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { Providers } from "@/app/providers";
import { router } from "@/app/router";
import "@/styles/index.css";

async function enableMocking() {
  // MSW chỉ chạy trong dev (service worker cần http origin — bản file:// không dùng).
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MSW === "false") return;
  const { worker } = await import("@/mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass" });
}

enableMocking().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </StrictMode>,
  );
});
