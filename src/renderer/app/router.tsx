import { createHashRouter, Navigate } from "react-router";
import { ExamRoute } from "@/features/exam/routes/ExamRoute";
import { DeviceCheckRoute } from "@/features/device-check/routes/DeviceCheckRoute";
import { DesktopHomeDemoRoute } from "@/features/demo/DesktopHomeDemoRoute";
import { AssessmentPlayerDemoRoute } from "@/features/demo/AssessmentPlayerDemoRoute";
import { TestDayShellDemoRoute } from "@/features/demo/TestDayShellDemoRoute";
import { TEST_DAY_PATHS, TestDayGuard } from "@/features/test-day/guard";
import { SignInRoute } from "@/features/test-day/routes/SignInRoute";
import { ConfirmExamRoute } from "@/features/test-day/routes/ConfirmExamRoute";
import { WaitCheckInRoute } from "@/features/test-day/routes/WaitCheckInRoute";
import { DevicesRoute } from "@/features/test-day/routes/DevicesRoute";
import { StartExamRoute } from "@/features/test-day/routes/StartExamRoute";
import { EndedRoute } from "@/features/test-day/routes/EndedRoute";

/**
 * Hash router — bản đóng gói chạy từ file://, BrowserRouter không hoạt động.
 * Slug tiếng Việt không dấu (§7).
 *
 * Luồng ngày thi TD-01 → TD-05 → SCR-23 nằm dưới TestDayGuard: máy trạng thái
 * test-day quyết định màn nào được hiện (BR-11, UC-18).
 */
export const router = createHashRouter([
  { path: "/", element: <Navigate to={TEST_DAY_PATHS.signIn} replace /> },
  {
    element: <TestDayGuard />,
    children: [
      { path: TEST_DAY_PATHS.signIn, element: <SignInRoute /> },
      { path: TEST_DAY_PATHS.confirmExam, element: <ConfirmExamRoute /> },
      { path: TEST_DAY_PATHS.waitCheckIn, element: <WaitCheckInRoute /> },
      { path: TEST_DAY_PATHS.devices, element: <DevicesRoute /> },
      { path: TEST_DAY_PATHS.start, element: <StartExamRoute /> },
      { path: TEST_DAY_PATHS.ended, element: <EndedRoute /> },
      { path: "/thi/:sessionId", element: <ExamRoute /> },
    ],
  },
  { path: "/desktop-demos/home", element: <DesktopHomeDemoRoute /> },
  { path: "/desktop-demos/device-check", element: <DeviceCheckRoute /> },
  { path: "/thi-thu", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/assessment-player", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/test-day-shell", element: <TestDayShellDemoRoute /> },
]);
