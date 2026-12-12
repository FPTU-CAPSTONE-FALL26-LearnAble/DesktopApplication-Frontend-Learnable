/**
 * Vietnamese desktop copy: the same shape as `desktop` in `desktop.ts`, shown once the student chooses Tiếng Việt.
 *
 * A namespace that still points at the English object is not translated yet; `desktop.vi.test.ts` lists the
 * ones that are. Use the words the web app uses (`src/renderer/shared/strings/vi-VN.ts`) so the two apps read alike:
 * "bài thi" (exam), "máy chủ thi" (exam service), "giám thị" (invigilator), "giảng viên" (lecturer),
 * "Mã sinh viên" (student code), "câu trả lời" (answers), "Thử lại" (Retry).
 *
 * Spoken by NVDA and the Vietnamese voice too: short sentences, no "—", "·" or "/" inside a sentence, key names as
 * they are printed on the keyboard (Ctrl, Alt, Shift, F12).
 */
import type { Catalog } from "@shared/strings/catalog-type";
import { desktop } from "@shared/strings/desktop";

export type DesktopStrings = typeof desktop;
type Vi<K extends keyof DesktopStrings> = Catalog<DesktopStrings[K]>;

// ── Start-up and connection ────────────────────────────────────────────────────────────────────────────────────────

const boot: Vi<"boot"> = {
  title: "Không thể khởi tạo đăng nhập bảo mật",
  storageFailed: "Không mở được kho lưu trữ bảo mật. Hãy thử lại, hoặc xoá thông tin đăng nhập đã lưu để đăng nhập lại.",
  clearFailed: "Không xoá được thông tin đăng nhập đã lưu. Vui lòng thử lại.",
  retry: "Thử lại",
  clear: "Xoá thông tin đăng nhập đã lưu",
};

const securityLogLocalOnly = " Các sự kiện được ghi trên máy tính này và máy chủ thi chưa nhận được.";

const suspension: Vi<"suspension"> = {
  title: "Tạm dừng làm bài",
  reasons: {
    "forbidden-process-detected": "Có một ứng dụng bị cấm đang chạy. Câu trả lời của bạn không bị ảnh hưởng. Chỉ đóng ứng dụng đó thì bài thi chưa tiếp tục.",
    "process-inspection-unavailable": "Không kiểm tra được các ứng dụng bị cấm, nên việc làm bài tạm dừng cho đến khi kiểm tra hoạt động trở lại.",
    "required-window-control-failed": "Một chức năng điều khiển cửa sổ bắt buộc của bài thi đã ngừng hoạt động.",
    "required-input-control-failed": "Các phím chặn chuyển ứng dụng đã ngừng hoạt động. Câu trả lời của bạn không bị ảnh hưởng. Việc làm bài sẽ tự tiếp tục khi chúng hoạt động trở lại. Với lý do này, bạn không cần giám thị hỗ trợ.",
    "service-disconnected": "Không kết nối được máy chủ thi trong 30 giây. Câu trả lời của bạn được lưu trên máy này. Việc làm bài sẽ tự tiếp tục khi máy chủ được xác nhận lại. Với lý do này, bạn không cần giám thị hỗ trợ.",
    "deadline-expired": "Đã hết thời gian làm bài.",
    "submission-reconciliation": "Bài thi đã được nộp và đang được xác nhận.",
    "sign-in-refused": "Máy chủ thi đã kết thúc phiên đăng nhập của bạn. Hãy đăng nhập lại bên dưới bằng đúng tài khoản đó để tiếp tục. Với lý do này, bạn không cần giám thị hỗ trợ.",
  },
  genericReason: "Một điều kiện bắt buộc của bài thi đã thay đổi.",
  reassurance: "Câu trả lời của bạn đã được lưu, và đồng hồ bài thi vẫn chạy đến giờ kết thúc ban đầu.",
  closeApps: (apps: readonly string[]) =>
    `Hãy tự đóng ${apps.join(", ")}. Ứng dụng thi sẽ không đóng giúp bạn, và các ứng dụng khác của bạn được giữ nguyên.`,
  staffCannotResume: "Giám thị không thể tiếp tục phiên này từ đây. Hãy khắc phục vấn đề nêu trên, rồi dùng khôi phục khẩn cấp hoặc khởi động lại ứng dụng. Câu trả lời đã lưu và giờ kết thúc ban đầu được giữ nguyên, và ứng dụng sẽ đọc lại bài làm của bạn từ máy chủ thi trước khi bạn làm tiếp.",
  loggingDegraded: (unrecorded: number) =>
    `Nhật ký bảo mật trên máy tính này đang bị gián đoạn: ${unrecorded} sự kiện bảo mật gần đây chưa được lưu.${securityLogLocalOnly} Câu trả lời của bạn không bị ảnh hưởng.`,
  loggingTrimmed: (dropped: number) =>
    `Nhật ký bảo mật đang bật.${securityLogLocalOnly} Đã xoá ${dropped} sự kiện cũ trên máy để giữ trong giới hạn dung lượng và thời gian, nên nhật ký của máy tính này không đầy đủ.`,
  loggingOn: `Nhật ký bảo mật đang bật.${securityLogLocalOnly} Nhật ký trên máy chỉ có ở máy tính này, có giới hạn dung lượng và thời gian, và quản trị viên có thể thay đổi nó.`,
  emergencyNote: "Khôi phục khẩn cấp gỡ bỏ các hạn chế nhưng không nộp bài thi. Nhấn Ctrl+Alt+Shift+F12 để gỡ bỏ ngay.",
};

const signInAgain: Vi<"signInAgain"> = {
  title: "Đăng nhập lại để tiếp tục",
  explain: "Máy chủ thi đã kết thúc phiên đăng nhập của bạn, nên việc làm bài tạm dừng. Câu trả lời của bạn được giữ trên máy tính này và sẽ được gửi khi bạn đăng nhập lại. Đồng hồ bài thi vẫn chạy đến giờ kết thúc ban đầu. Hãy đăng nhập bằng đúng tài khoản bạn đã dùng để bắt đầu bài thi này. Bạn vẫn ở trong bài thi này.",
  identifier: "Mã sinh viên",
  password: "Mật khẩu",
  submit: "Đăng nhập và tiếp tục",
  busy: "Đang đăng nhập…",
  restored: "Bạn đã đăng nhập lại. Việc làm bài tiếp tục, và các câu trả lời đã giữ đang được gửi.",
  error: (message: string) => `Lỗi: ${message}`,
  otherAccount: "Đó là một tài khoản khác. Hãy đăng nhập bằng đúng tài khoản bạn đã dùng để bắt đầu bài thi này.",
  passwordChange: "Tài khoản này cần đổi mật khẩu trước khi làm tiếp bài thi. Hãy nhờ giảng viên hỗ trợ.",
  invalid: "Mã sinh viên hoặc mật khẩu không đúng. Vui lòng thử lại.",
  notStudent: "Bài thi này cần tài khoản sinh viên. Hãy đăng nhập bằng đúng tài khoản bạn đã dùng để bắt đầu bài thi này.",
  notAccepted: "Máy chủ thi không chấp nhận lần đăng nhập đó. Vui lòng thử lại.",
  unavailable: "Không kiểm tra được thông tin đăng nhập. Hãy kiểm tra kết nối rồi thử lại.",
};

const serviceConnectivity: Vi<"serviceConnectivity"> = {
  interrupted: "Kết nối tới máy chủ thi bị gián đoạn. Bạn vẫn có thể làm bài thêm một lúc. Câu trả lời của bạn được lưu trên máy này và sẽ được gửi khi kết nối lại được máy chủ.",
  disconnected: "Việc làm bài tạm dừng vì không kết nối được máy chủ thi. Câu trả lời của bạn được lưu trên máy này, và đồng hồ bài thi vẫn chạy. Việc làm bài sẽ tự tiếp tục khi máy chủ được xác nhận. Bạn không cần giám thị để tiếp tục.",
  restored: "Đã kết nối lại máy chủ thi.",
};

// ── Lockdown notices ───────────────────────────────────────────────────────────────────────────────────────────────

const blockedResource: Vi<"blockedResource"> = {
  label: "Nội dung bị chặn",
  kinds: {
    navigation: "Đã chặn một trang không được phép trong bài thi này.",
    redirect: "Đã chặn việc chuyển hướng tới một trang không được phép.",
    popup: "Đã chặn một cửa sổ mới. Liên kết không mở được ra ngoài bài thi.",
    download: "Đã chặn một lượt tải xuống.",
    frame: "Đã chặn một trang nhúng không được phép.",
    request: "Đã chặn một kết nối không được phép trong bài thi này.",
    "clipboard-copy": "Không được sao chép trong bài thi này.",
    "clipboard-cut": "Không được cắt trong bài thi này.",
    "clipboard-paste": "Không được dán trong bài thi này.",
    print: "Không được in hoặc lưu trang trong bài thi này.",
    "developer-tools": "Công cụ cho nhà phát triển không dùng được trong bài thi này.",
    "view-source": "Không xem được mã nguồn trang trong bài thi này.",
    reload: "Không tải lại được trang trong lúc thi, vì làm vậy sẽ kết thúc phiên thi được bảo vệ.",
    "context-menu": "Menu chuột phải không dùng được trong bài thi này.",
    "alt-tab": "Phím Alt+Tab để chuyển ứng dụng bị chặn trong bài thi này.",
    "alt-esc": "Phím Alt+Esc để chuyển ứng dụng bị chặn trong bài thi này.",
    "ctrl-esc": "Phím tắt mở menu Start (Ctrl+Esc) bị chặn trong bài thi này.",
    "windows-key": "Phím Windows bị chặn trong bài thi này.",
    "windows-tab": "Task View (phím Windows+Tab) bị chặn trong bài thi này.",
    "alt-f4": "Phím Alt+F4 để đóng cửa sổ bị chặn trong bài thi này.",
  },
  notice: (what: string) => `${what} Bài thi và câu trả lời của bạn không bị ảnh hưởng.`,
  address: "Địa chỉ bị chặn:",
  dismiss: "Đóng thông báo",
};

/** The recovery phases the main process reports, in words. */
const recoveryPhase: Record<string, string> = {
  idle: "chưa bật",
  arming: "đang bật hạn chế",
  active: "hạn chế đang bật",
  released: "đã gỡ hạn chế",
};

const demoRecovery: Vi<"demoRecovery"> = {
  label: "Khôi phục bài thi",
  title: "Đã gỡ các hạn chế của bài thi",
  show: "Hiện khôi phục bài thi",
  hide: "Ẩn khôi phục bài thi",
  statusUnavailable: "Không có trạng thái khôi phục. Hãy dùng Ctrl+Alt+Shift+F12 hoặc Trình quản lý tác vụ của Windows.",
  exitFallback: "Dùng Ctrl+Alt+Shift+F12 hoặc Trình quản lý tác vụ của Windows để thoát.",
  status: (phase: string | undefined, reason: string | null | undefined) =>
    `Khôi phục: ${phase ? (recoveryPhase[phase] ?? phase) : "đang kiểm tra"}${reason ? ` (${reason})` : ""}.${phase === "released" ? " Hãy khởi động lại ứng dụng để làm tiếp bài thi." : ""}`,
  leaseLimit: (minutes: number) => `Các hạn chế kéo dài tối đa ${minutes} phút.`,
  details: (leaseLimit: string) =>
    `${leaseLimit} Thoát khẩn cấp: Ctrl+Alt+Shift+F12. Màn hình bảo mật của Windows và Trình quản lý tác vụ vẫn dùng được. Khôi phục cưỡng bức có thể làm mất những chỉnh sửa chưa lưu. Bài làm đã lưu trên máy này vẫn khôi phục được. Thoát không nộp bài thi.`,
};

export const desktopVi: Catalog<DesktopStrings> = {
  testDay: desktop.testDay,
  deviceCheck: desktop.deviceCheck,
  examPlayer: desktop.examPlayer,
  accessibilityPanel: desktop.accessibilityPanel,
  boot,
  preflight: desktop.preflight,
  examEntry: desktop.examEntry,
  suspension,
  signInAgain,
  serviceConnectivity,
  blockedResource,
  demoRecovery,
  readAloud: desktop.readAloud,
  readAloudControl: desktop.readAloudControl,
  deviceProtection: desktop.deviceProtection,
};
