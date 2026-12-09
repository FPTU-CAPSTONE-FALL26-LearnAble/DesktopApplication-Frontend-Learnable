import { createHashRouter } from "react-router";
import { ExamEntryRoute } from "./routes/ExamEntryRoute";
import { SchedulePolicyRoute } from "./routes/SchedulePolicyRoute";
import { DeviceCheckRoute } from "@/features/device-check";
import { DesktopHomeDemoRoute } from "@/app/dev/demos/DesktopHomeDemoRoute";
import { AssessmentPlayerDemoRoute } from "@/app/dev/demos/AssessmentPlayerDemoRoute";
import { TestDayShellDemoRoute } from "@/app/dev/demos/TestDayShellDemoRoute";
import { CodingWorkspaceDemoRoute } from "@/app/dev/demos/CodingWorkspaceDemoRoute";
import { PlantUmlWorkspaceDemoRoute } from "@/app/dev/demos/PlantUmlWorkspaceDemoRoute";
import { SubmissionReceiptDemoRoute } from "@/app/dev/demos/SubmissionReceiptDemoRoute";
import { AudioCuesDemoRoute } from "@/app/dev/demos/AudioCuesDemoRoute";
import { QuestionAudioDemoRoute } from "@/app/dev/demos/QuestionAudioDemoRoute";
import { PresenceDemoRoute } from "@/app/dev/demos/PresenceDemoRoute";
import { TEST_DAY_PATHS, TestDayGuard } from "@/features/exam-day";
import { SignInRoute, GestureUpdateRoute, WelcomeRoute } from "@/features/exam-day";
import { ConfirmExamRoute } from "@/features/exam-day";
import { WaitCheckInRoute } from "@/features/exam-day";
import { DevicesRoute } from "@/features/exam-day";
import { ConsentRoute } from "@/features/exam-day";
import { ProtectedStartRoute } from "./routes/ProtectedStartRoute";
import { EndedRoute } from "@/features/exam-day";

/**
 * Hash router — bản đóng gói chạy từ file://, BrowserRouter không hoạt động.
 * Slug tiếng Việt không dấu (§7).
 *
 * Luồng ngày thi TD-01 → TD-05 → SCR-23 nằm dưới TestDayGuard: máy trạng thái
 * test-day quyết định màn nào được hiện (BR-11, UC-18).
 */
export const router = createHashRouter([
  { path: "/schedules/:scheduleId/policy", element: <SchedulePolicyRoute /> },
  // Welcome: sign in on the website, or continue to the exam sign-in (TD-01). Outside the guard, which would send
  // a signed-out student straight to TD-01.
  { path: "/", element: <WelcomeRoute /> },
  {
    element: <TestDayGuard />,
    children: [
      { path: TEST_DAY_PATHS.signIn, element: <SignInRoute /> },
      { path: TEST_DAY_PATHS.gestureUpdate, element: <GestureUpdateRoute /> },
      { path: TEST_DAY_PATHS.confirmExam, element: <ConfirmExamRoute /> },
      { path: TEST_DAY_PATHS.waitCheckIn, element: <WaitCheckInRoute /> },
      { path: TEST_DAY_PATHS.devices, element: <DevicesRoute /> },
      { path: TEST_DAY_PATHS.consent, element: <ConsentRoute /> },
      { path: TEST_DAY_PATHS.start, element: <ProtectedStartRoute /> },
      { path: TEST_DAY_PATHS.ended, element: <EndedRoute /> },
      { path: "/thi/:attemptId", element: <ExamEntryRoute /> },
    ],
  },
  { path: "/desktop-demos/home", element: <DesktopHomeDemoRoute /> },
  { path: "/desktop-demos/device-check", element: <DeviceCheckRoute /> },
  { path: "/thi-thu", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/assessment-player", element: <AssessmentPlayerDemoRoute /> },
  { path: "/desktop-demos/test-day-shell", element: <TestDayShellDemoRoute /> },
  { path: "/desktop-demos/coding-workspace", element: <CodingWorkspaceDemoRoute /> },
  { path: "/desktop-demos/plantuml-workspace", element: <PlantUmlWorkspaceDemoRoute /> },
  { path: "/desktop-demos/submission-receipt", element: <SubmissionReceiptDemoRoute /> },
  { path: "/desktop-demos/audio-cues", element: <AudioCuesDemoRoute /> },
  { path: "/desktop-demos/question-audio", element: <QuestionAudioDemoRoute /> },
  { path: "/desktop-demos/presence", element: <PresenceDemoRoute /> },
]);
