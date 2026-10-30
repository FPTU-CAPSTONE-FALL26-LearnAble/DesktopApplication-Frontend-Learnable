/**
 * Test-day — controller BẤT ĐỒNG BỘ quanh reducer thuần.
 *
 * Gọi API + realtime qua port rồi dispatch kết quả. KHÔNG giữ trạng thái luồng:
 * đọc bản mới nhất qua `getState`. Chỉ giữ một thứ: đăng ký realtime của ca đang
 * xác nhận (để hủy khi đổi ca / đăng xuất / xong).
 */
import type { DeviceResult, Event, MachineState, TestDayPorts } from "./types";

export interface TestDayController {
  /** TD-01 xong (sau khi API đăng nhập thành công): tải ca thi hôm nay. */
  signedIn(): Promise<void>;
  /** Thử lại khi `error = "load"`. */
  retryLoad(): Promise<void>;
  /** TD-02: xác nhận ca → tải trạng thái → bước tiếp theo. */
  confirmExam(enrollmentId: string): Promise<void>;
  /** TD-03 (nhiều ca): quay lại chọn ca khác. */
  chooseAnother(): void;
  /** TD-04 xong: gửi kết quả lên server rồi sang TD-05. Lỗi → thử lại được. */
  devicesDone(result: DeviceResult): Promise<void>;
  /** TD-05: bấm Start exam. */
  start(): Promise<void>;
  signOut(): void;
  /** Hủy realtime (unmount app / test). */
  dispose(): void;
}

export function createTestDayController(opts: {
  ports: TestDayPorts;
  dispatch: (event: Event) => void;
  getState: () => MachineState;
}): TestDayController {
  const { ports, dispatch, getState } = opts;
  let unsubscribe: (() => void) | null = null;
  let subscribedId: string | null = null;

  const stopEvents = () => {
    unsubscribe?.();
    unsubscribe = null;
    subscribedId = null;
  };

  async function loadEnrollments(): Promise<void> {
    try {
      const enrollments = await ports.api.listTodayEnrollments();
      dispatch({ type: "ENROLLMENTS_LOADED", enrollments, now: ports.clock.now() });
    } catch {
      dispatch({ type: "LOAD_FAILED" });
      return;
    }
    // Phiên đang dở được chọn sẵn → tải trạng thái luôn (UC-18).
    if (getState().step === "loading" && getState().context.enrollment) await loadStatus();
  }

  /** GET trạng thái ca đã xác nhận, rồi nghe realtime từ mốc đó. */
  async function loadStatus(): Promise<void> {
    const enrollment = getState().context.enrollment;
    if (!enrollment) return;
    const id = enrollment.enrollmentId;
    let status;
    try {
      status = await ports.api.getEnrollmentStatus(id);
    } catch {
      dispatch({ type: "LOAD_FAILED" });
      return;
    }
    // Người dùng đã đổi ca / đăng xuất trong lúc chờ → bỏ kết quả cũ.
    if (getState().context.enrollment?.enrollmentId !== id) return;
    dispatch({ type: "STATUS_LOADED", status });

    const step = getState().step;
    if (step === "ended" || step === "inExam") {
      stopEvents();
      return;
    }
    if (subscribedId !== id) {
      stopEvents();
      subscribedId = id;
      unsubscribe = ports.events.subscribe(id, status, (event) => {
        dispatch(event);
        const after = getState().step;
        if (after === "ended" || after === "inExam") stopEvents();
      });
    }
  }

  return {
    async signedIn() {
      dispatch({ type: "SIGNED_IN" });
      await loadEnrollments();
    },

    async retryLoad() {
      const { step, context } = getState();
      if (step !== "loading" || context.error !== "load") return;
      if (context.enrollment) await loadStatus();
      else await loadEnrollments();
    },

    async confirmExam(enrollmentId) {
      dispatch({ type: "EXAM_CONFIRMED", enrollmentId });
      if (getState().step !== "loading") return; // ca không hợp lệ → reducer bỏ qua
      await loadStatus();
    },

    chooseAnother() {
      const before = getState().step;
      dispatch({ type: "CHOOSE_ANOTHER" });
      if (before !== getState().step) stopEvents();
    },

    async devicesDone(result) {
      const enrollment = getState().context.enrollment;
      if (getState().step !== "devices" || !enrollment) return;
      const { cameraOk, gestureAvailable, audioOk } = result;
      try {
        const { flagged } = await ports.api.reportDeviceCheck(enrollment.enrollmentId, {
          cameraOk,
          gestureAvailable,
          audioOk,
        });
        dispatch({ type: "DEVICES_DONE", result, flagged });
      } catch {
        dispatch({ type: "DEVICE_REPORT_FAILED" });
      }
    },

    async start() {
      const enrollment = getState().context.enrollment;
      if (getState().step !== "ready" || !enrollment) return;
      dispatch({ type: "START_PRESSED" });
      try {
        const session = await ports.api.startEnrollment(enrollment.enrollmentId);
        dispatch({ type: "START_OK", session });
        stopEvents();
      } catch (error) {
        const notStartable = ports.api.isNotStartable(error);
        dispatch({ type: "START_FAILED", notStartable });
        // 409: đề chưa mở / đã hết ca → đọc lại trạng thái để màn đúng.
        if (notStartable) await loadStatus();
      }
    },

    signOut() {
      stopEvents();
      dispatch({ type: "SIGNED_OUT" });
    },

    dispose: stopEvents,
  };
}
