import { Navigate, Outlet, useLocation } from "react-router";
import type { MachineState, Step } from "./machine/types";
import { useTestDayState } from "./store/testDayStore";

/**
 * Đường dẫn của từng bước (slug tiếng Việt không dấu như các route sẵn có).
 * `loading` không có route riêng: màn đang đứng giữ nguyên và tự hiện trạng thái
 * tải, nên guard không đẩy đi đâu.
 */
export const TEST_DAY_PATHS = {
  signIn: "/dang-nhap",
  gestureUpdate: "/cap-nhat-cu-chi",
  confirmExam: "/xac-nhan-ca-thi",
  waitCheckIn: "/cho-diem-danh",
  devices: "/kiem-tra-thiet-bi",
  consent: "/dong-y-ghi-nhan-hoat-dong",
  start: "/bat-dau-thi",
  ended: "/ca-thi-ket-thuc",
} as const;

const PATH_FOR_STEP: Record<Exclude<Step, "loading" | "inExam">, string> = {
  signIn: TEST_DAY_PATHS.signIn,
  gestureUpdate: TEST_DAY_PATHS.gestureUpdate,
  confirmExam: TEST_DAY_PATHS.confirmExam,
  noExam: TEST_DAY_PATHS.confirmExam,
  waitCheckIn: TEST_DAY_PATHS.waitCheckIn,
  devices: TEST_DAY_PATHS.devices,
  consent: TEST_DAY_PATHS.consent,
  waitOpen: TEST_DAY_PATHS.start,
  ready: TEST_DAY_PATHS.start,
  starting: TEST_DAY_PATHS.start,
  startError: TEST_DAY_PATHS.start,
  ended: TEST_DAY_PATHS.ended,
};

/** Route mà máy đang ở bước đó phải hiển thị; null = đứng yên (đang tải). */
export function expectedPath(state: MachineState): string | null {
  const { step, context } = state;
  if (step === "loading") return null;
  if (step === "inExam") {
    const attemptId = context.attempt?.attemptId;
    return attemptId ? `/thi/${encodeURIComponent(attemptId)}` : null;
  }
  return PATH_FOR_STEP[step];
}

/**
 * Layout route bọc các màn test-day: URL lệch với bước của máy (deep link, nút
 * lùi, hot reload, sự kiện đẩy tới) → chuyển hẳn sang đúng màn, `replace` để nút
 * lùi không đưa về bước đã qua (BR-11).
 */
export function TestDayGuard() {
  const location = useLocation();
  const path = useTestDayState(expectedPath);
  if (path !== null && path !== location.pathname) return <Navigate to={path} replace />;
  return <Outlet />;
}
