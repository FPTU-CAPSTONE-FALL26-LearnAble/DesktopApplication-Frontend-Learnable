import { createHashRouter, Navigate } from "react-router";
import { LoginRoute } from "@/features/auth/routes/LoginRoute";
import { ExamRoute } from "@/features/exam/routes/ExamRoute";
import { DeviceCheckRoute } from "@/features/device-check/routes/DeviceCheckRoute";
import { WaitingRoute } from "@/features/waiting/routes/WaitingRoute";
import { DesktopHomeDemoRoute } from "@/features/demo/DesktopHomeDemoRoute";
import { AssessmentPlayerDemoRoute } from "@/features/demo/AssessmentPlayerDemoRoute";
import { TestDayShellDemoRoute } from "@/features/demo/TestDayShellDemoRoute";

/**
 * Hash router — bản đóng gói chạy từ file://, BrowserRouter không hoạt động.
 * Slug tiếng Việt không dấu (§7).
 */
export const router = createHashRouter([
  { path: "/", element: <Navigate to="/kiem-tra-thiet-bi" replace /> },
  { path: "/dang-nhap", element: <LoginRoute /> },
  { path: "/kiem-tra-thiet-bi", element: <DeviceCheckRoute /> },
  { path: "/cho-thi", element: <WaitingRoute /> },
  { path: "/thi/:sessionId", element: <ExamRoute /> },
  { path: "/desktop-demos/home", element: <DesktopHomeDemoRoute /> },
  { path: "/thi-thu", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/assessment-player", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/test-day-shell", element: <TestDayShellDemoRoute /> },
]);
