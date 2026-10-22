import { createHashRouter, Navigate } from "react-router";
import { LoginRoute } from "@/features/auth/routes/LoginRoute";
import { ExamRoute } from "@/features/exam/routes/ExamRoute";
import { DeviceCheckRoute } from "@/features/device-check/routes/DeviceCheckRoute";
import { WaitingRoute } from "@/features/waiting/routes/WaitingRoute";
import { DesktopHomeDemoRoute } from "@/features/demo/DesktopHomeDemoRoute";

/**
 * Hash router — bản đóng gói chạy từ file://, BrowserRouter không hoạt động.
 * Slug tiếng Việt không dấu (§7).
 */
export const router = createHashRouter([
  { path: "/", element: <Navigate to="/desktop-demos/home" replace /> },
  { path: "/dang-nhap", element: <LoginRoute /> },
  { path: "/kiem-tra-thiet-bi", element: <DeviceCheckRoute /> },
  { path: "/cho-thi", element: <WaitingRoute /> },
  { path: "/thi/:sessionId", element: <ExamRoute /> },
  { path: "/desktop-demos/home", element: <DesktopHomeDemoRoute /> },
]);
