/**
 * Vietnamese desktop copy: the same shape as `desktop` in `desktop.ts`, shown once the student chooses Tiếng Việt.
 *
 * Add an English line in `desktop.ts`, and typecheck asks for it here; `desktop.vi.test.ts` checks no English is
 * left in a namespace it lists as translated (all of them, now). Use the words the web app uses (`src/renderer/shared/strings/vi-VN.ts`) so the two apps read alike:
 * "bài thi" (exam), "máy chủ thi" (exam service), "giám thị" (invigilator), "giảng viên" (lecturer),
 * "Mã sinh viên" (student code), "câu trả lời" (answers), "Thử lại" (Retry).
 *
 * Spoken by NVDA and the Vietnamese voice too: short sentences, no "—", "·" or "/" inside a sentence, key names as
 * they are printed on the keyboard (Ctrl, Alt, Shift, F12).
 */
import type { Catalog } from "@shared/strings/catalog-type";
import type { desktop } from "@shared/strings/desktop";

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

const securityLogLocalOnly = "Các sự kiện bảo mật chỉ được ghi trên máy tính này, không gửi tới máy chủ thi.";

const suspension: Vi<"suspension"> = {
  title: "Tạm dừng làm bài",
  reasons: {
    "forbidden-process-detected": "Có một ứng dụng bị cấm đang chạy.",
    "process-inspection-unavailable": "Không kiểm tra được các ứng dụng đang chạy.",
    "required-window-control-failed": "Một chức năng điều khiển cửa sổ thi đã ngừng hoạt động.",
    "required-input-control-failed": "Các phím chặn chuyển ứng dụng đã ngừng hoạt động. Việc làm bài sẽ tự tiếp tục khi chúng hoạt động lại.",
    "service-disconnected": "Không kết nối được máy chủ thi trong 30 giây. Việc làm bài sẽ tự tiếp tục khi có kết nối lại.",
    "deadline-expired": "Đã hết thời gian làm bài.",
    "submission-reconciliation": "Bài thi đã được nộp và đang được xác nhận.",
    "sign-in-refused": "Phiên đăng nhập của bạn đã kết thúc. Hãy đăng nhập lại bên dưới để tiếp tục.",
  },
  genericReason: "Một yêu cầu của bài thi đã thay đổi.",
  reassurance: "Câu trả lời của bạn đã được lưu. Đồng hồ vẫn chạy đến giờ kết thúc ban đầu.",
  closeApps: (apps: readonly string[]) => `Hãy đóng ${apps.join(", ")}. Ứng dụng thi sẽ không đóng giúp bạn.`,
  staffCannotResume: "Để tiếp tục, hãy khắc phục vấn đề này, rồi dùng khôi phục khẩn cấp hoặc khởi động lại ứng dụng. Giám thị không thể tiếp tục giúp bạn.",
  loggingDegraded: (unrecorded: number) =>
    `${securityLogLocalOnly} ${unrecorded} sự kiện gần đây chưa được ghi. Câu trả lời của bạn không bị ảnh hưởng.`,
  loggingTrimmed: (dropped: number) =>
    `${securityLogLocalOnly} Đã xoá ${dropped} sự kiện cũ, nên nhật ký không đầy đủ.`,
  loggingOn: `${securityLogLocalOnly} Quản trị viên có thể thay đổi nhật ký này.`,
  emergencyNote: "Khôi phục khẩn cấp (Ctrl+Alt+Shift+F12) gỡ bỏ các hạn chế. Bài thi không bị nộp.",
};

const signInAgain: Vi<"signInAgain"> = {
  title: "Đăng nhập lại để tiếp tục",
  explain: "Phiên đăng nhập của bạn đã kết thúc, nên việc làm bài tạm dừng. Hãy đăng nhập bằng tài khoản bạn đã dùng để bắt đầu bài thi. Câu trả lời được giữ và đồng hồ vẫn chạy.",
  identifier: "Mã sinh viên",
  password: "Mật khẩu",
  submit: "Đăng nhập và tiếp tục",
  busy: "Đang đăng nhập…",
  restored: "Bạn đã đăng nhập lại. Việc làm bài tiếp tục.",
  error: (message: string) => `Lỗi: ${message}`,
  otherAccount: "Đó là tài khoản khác. Hãy dùng tài khoản bạn đã dùng để bắt đầu bài thi.",
  passwordChange: "Tài khoản này cần đổi mật khẩu trước. Hãy nhờ giảng viên hỗ trợ.",
  invalid: "Mã sinh viên hoặc mật khẩu không đúng. Hãy thử lại.",
  notStudent: "Bài thi này cần tài khoản sinh viên. Hãy dùng tài khoản bạn đã dùng để bắt đầu bài thi.",
  notAccepted: "Máy chủ thi không chấp nhận lần đăng nhập đó. Hãy thử lại.",
  unavailable: "Không kiểm tra được thông tin đăng nhập. Hãy kiểm tra kết nối rồi thử lại.",
};

const serviceConnectivity: Vi<"serviceConnectivity"> = {
  interrupted: "Mất kết nối tới máy chủ thi. Hãy tiếp tục làm bài. Câu trả lời được lưu và sẽ được gửi khi có kết nối lại.",
  disconnected: "Việc làm bài tạm dừng vì không kết nối được máy chủ thi. Câu trả lời đã được lưu, và việc làm bài sẽ tự tiếp tục khi có kết nối lại.",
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
    reload: "Không tải lại được trang trong lúc thi.",
    "context-menu": "Menu chuột phải không dùng được trong bài thi này.",
    "alt-tab": "Phím Alt+Tab để chuyển ứng dụng bị chặn trong bài thi này.",
    "alt-esc": "Phím Alt+Esc để chuyển ứng dụng bị chặn trong bài thi này.",
    "ctrl-esc": "Phím tắt mở menu Start (Ctrl+Esc) bị chặn trong bài thi này.",
    "windows-key": "Phím Windows bị chặn trong bài thi này.",
    "windows-tab": "Task View (phím Windows+Tab) bị chặn trong bài thi này.",
    "alt-f4": "Phím Alt+F4 để đóng cửa sổ bị chặn trong bài thi này.",
  },
  notice: (what: string) => `${what} Câu trả lời của bạn không bị ảnh hưởng.`,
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

// ── Test-day flow (TD-01 → TD-05) ──────────────────────────────────────────────────────────────────────────────────
// Web terms: "Điểm danh" (check-in), "Phòng", "Chỗ ngồi", "Ca thi" (shift), "Trợ năng" (Accessibility), "Nộp bài".

const pageTitle = (screen: string) => `${screen} — LearnAble`;

const testDay: Vi<"testDay"> = {
  entryStatusFailed: "Không xác minh được quyền vào thi. Hãy kiểm tra kết nối rồi thử lại.",
  retryEntryStatus: "Kiểm tra lại quyền vào thi",
  refreshSchedules: "Tải lại lịch thi",
  signOutFailed: "Không xoá được thông tin đăng nhập bảo mật. Vui lòng đăng xuất lại.",
  steps: {
    signIn: "Đăng nhập",
    confirmExam: "Xác nhận bài thi",
    checkIn: "Điểm danh",
    devices: "Kiểm tra thiết bị",
    start: "Vào thi",
  },
  stepsLabel: "Các bước vào thi",
  stepDone: "đã xong",
  stepCurrent: "bước hiện tại",
  stepOf: (step: number, total: number) => `Bước ${step} trên ${total}:`,

  identity: {
    label: "Thông tin của bạn",
    connected: "Đã kết nối",
    candidate: (name: string, id: string) => `${name} · ${id}`,
    cameraOn: "Camera đang bật",
    noCamera: "Không có camera – dùng bàn phím",
  },

  footer: {
    repeat: "Nghe lại",
    repeatKeys: "Ctrl + 5",
    repeatSpoken: "Nhấn Ctrl + 5 để nghe lại màn hình này.",
    label: "Thao tác trên màn hình",
    primaryKeys: "Ctrl + Enter",
  },

  common: {
    errorPrefix: "Lỗi:",
    introLabel: "Về bước này",
    bannerLabel: { info: "Trạng thái", success: "Đã xong", warning: "Lưu ý", danger: "Có lỗi" },
    loading: "Đang tải các bài thi của bạn…",
    entryUnavailable: "Đã chọn bài thi của bạn. Hiện chưa vào thi được.",
    loadError: "Không tải được các bài thi của bạn. Hãy kiểm tra kết nối rồi thử lại.",
    retry: "Thử lại",
    logOut: "Đăng xuất",
    room: "Phòng",
    seat: "Chỗ ngồi",
    notAssigned: "Chưa xếp",
    shift: "Ca thi",
    date: "Ngày",
    duration: "Thời lượng",
    minutes: (n: number) => `${n} phút`,
    today: (date: string) => `Hôm nay, ${date}`,
    preferencesDefaults:
      "Không tải được cài đặt trợ năng đã lưu của bạn, nên đang dùng cài đặt chuẩn. Bạn có thể đổi bằng nút Trợ năng.",
    preferencesSynced:
      "Đã áp dụng cài đặt trợ năng đã lưu của bạn. Bạn có thể chỉnh bất cứ lúc nào bằng nút Trợ năng.",
  },

  welcome: {
    pageTitle: pageTitle("Chào mừng"),
    title: "Chào mừng đến với LearnAble",
    lead: "Hãy chọn việc bạn muốn làm.",
    choicesLabel: "Bạn muốn làm gì?",
    website: {
      title: "Đăng nhập trên trang web LearnAble",
      description: "Học, luyện tập và xem kết quả trên trình duyệt web.",
      opensBrowser: "Mở trong trình duyệt web.",
    },
    exam: {
      title: "Tiếp tục để làm bài thi",
      description: "Đăng nhập tại đây bằng mã sinh viên để làm bài thi hôm nay.",
    },
    status: "Hãy chọn đăng nhập trên trang web, hoặc tiếp tục để làm bài thi.",
  },

  signIn: {
    pageTitle: pageTitle("Đăng nhập"),
    title: "Đăng nhập",
    lead: "Để bắt đầu bài thi, hãy nhập mã sinh viên và mật khẩu, rồi nhấn Đăng nhập.",
    next: "Tiếp theo, bạn sẽ xác nhận bài thi, được điểm danh, kiểm tra thiết bị và bắt đầu.",
    email: "Mã sinh viên",
    emailPlaceholder: "Nhập mã sinh viên",
    password: "Mật khẩu",
    passwordPlaceholder: "Nhập mật khẩu",
    showPassword: "Hiện mật khẩu",
    formLabel: "Biểu mẫu đăng nhập",
    introLabel: "Về việc đăng nhập",
    hidePassword: "Ẩn mật khẩu",
    action: "Đăng nhập",
    signingIn: "Đang đăng nhập…",
    status: "Hãy nhập mã sinh viên và mật khẩu để tiếp tục.",
    statusAfterError: "Hãy nhập lại mật khẩu để tiếp tục.",
    passwordAgain: "Hãy nhập lại mật khẩu. Mã sinh viên vẫn được giữ.",
    errRequired: (field: string) => `Hãy nhập ${field.charAt(0).toLowerCase()}${field.slice(1)}.`,
    errInvalid: "Mã sinh viên hoặc mật khẩu không đúng. Vui lòng thử lại.",
    errStudent: "Việc thi trên ứng dụng máy tính cần tài khoản sinh viên.",
    errStorage: "Không lưu được thông tin đăng nhập một cách bảo mật. Vui lòng thử lại.",
    errResponse: "Máy chủ trả về phản hồi đăng nhập không hợp lệ. Hãy thử lại hoặc liên hệ bộ phận hỗ trợ.",
    errValidation: "Hãy kiểm tra mã sinh viên và mật khẩu, rồi thử lại.",
    errServer: "Tạm thời chưa đăng nhập được. Vui lòng thử lại.",
    errPasswordChange:
      "Tài khoản của bạn cần đổi mật khẩu trước khi làm bài thi. Hãy đăng nhập lại bằng mật khẩu hiện tại, ứng dụng sẽ yêu cầu bạn chọn mật khẩu mới.",
    passwordChanged: "Đã đổi mật khẩu. Hãy đăng nhập lại bằng mật khẩu mới.",
    errChangeExpired:
      "Phiên đăng nhập đã kết thúc trước khi đổi mật khẩu, nên mật khẩu chưa được đổi. Hãy đăng nhập lại bằng mật khẩu hiện tại để thử lại.",
    errSignInEnded: "Phiên đăng nhập của bạn đã kết thúc. Vui lòng đăng nhập lại để tiếp tục.",
    errDeactivated: "Tài khoản của bạn đã bị vô hiệu hoá. Vui lòng liên hệ quản trị viên.",
    errNetwork: "Không kết nối được máy chủ. Hãy kiểm tra kết nối rồi thử lại.",
  },

  // TODO: native-speaker review needed for Vietnamese face sign-in copy.
  faceSignIn: {
    button: "Đăng nhập bằng khuôn mặt",
    usePassword: "Dùng mật khẩu thay thế",
    lead: "Đăng nhập bằng khuôn mặt, hoặc dùng mật khẩu thay thế.",
    notice: "Camera sẽ chụp khuôn mặt của bạn và so sánh với ảnh thẻ sinh viên. Hình chụp không được lưu lại.",
    cancel: "Hủy",
    cameraLabel: "Camera",
    opening: "Đang mở camera.",
    matching: "Đang kiểm tra khuôn mặt.",
    busy: "Máy chủ đang bận. Vui lòng đợi.",
    signingIn: "Đang đăng nhập.",
    confirmHeading: (displayName: string, universityName: string, studentCode?: string) =>
      studentCode
        ? `Bạn có phải ${displayName}, mã sinh viên ${studentCode}, từ ${universityName} không?`
        : `Bạn có phải ${displayName}, từ ${universityName} không?`,
    confirmYes: "Đúng, đăng nhập giúp tôi",
    confirmNo: "Không phải tôi",
    framing: {
      noImage: "Camera không có hình. Hãy kiểm tra xem ống kính có bị che không.",
      noFace: "Không thấy khuôn mặt của bạn. Hãy quay mặt về phía màn hình.",
      multipleFaces: "Tôi thấy nhiều hơn một người. Hãy đảm bảo bạn ở một mình.",
      tooSmall: "Hãy lại gần hơn.",
      tooLarge: "Hãy lùi ra một chút.",
      moveLeft: "Hãy di chuyển sang bên trái của bạn.",
      moveRight: "Hãy di chuyển sang bên phải của bạn.",
      lowerHead: "Hãy cúi đầu xuống một chút.",
      raiseHead: "Hãy ngẩng đầu lên một chút.",
      good: "Hãy giữ yên.",
    },
    errNotClear: "Khuôn mặt của bạn chưa đủ rõ. Hãy thử lại.",
    errNoMatch: "Không nhận ra bạn. Hãy thử lại hoặc dùng mật khẩu.",
    errTicketInvalid: "Thao tác quá lâu. Hãy thử lại hoặc dùng mật khẩu.",
    errRateLimited: "Máy chủ vẫn đang bận. Hãy thử lại hoặc dùng mật khẩu.",
    errUnavailable: "Đăng nhập bằng khuôn mặt hiện không khả dụng. Hãy dùng mật khẩu.",
    errCameraOpen: "Không thể mở camera. Hãy dùng mật khẩu.",
    errFramingTimeout: "Không lấy được hình rõ. Hãy dùng mật khẩu hoặc thử lại.",
  },

  changePassword: {
    pageTitle: pageTitle("Đổi mật khẩu"),
    title: "Đổi mật khẩu",
    formLabel: "Biểu mẫu đổi mật khẩu",
    lead: "Tài khoản của bạn cần đổi mật khẩu trước khi làm bài thi. Hãy nhập mật khẩu bạn vừa dùng để đăng nhập, rồi chọn mật khẩu mới và nhập hai lần.",
    current: "Mật khẩu hiện tại",
    currentPlaceholder: "Nhập mật khẩu hiện tại",
    next: "Mật khẩu mới",
    nextPlaceholder: "Nhập mật khẩu mới",
    confirm: "Xác nhận mật khẩu mới",
    confirmPlaceholder: "Nhập lại mật khẩu mới",
    action: "Đổi mật khẩu",
    changing: "Đang đổi mật khẩu…",
    back: "Quay lại đăng nhập",
    status: "Hãy nhập mật khẩu hiện tại và mật khẩu mới để tiếp tục.",
    statusAfterError: "Mật khẩu chưa được đổi. Hãy nhập lại các mật khẩu.",
    errRequired: (field: string) => `Hãy nhập ${field.charAt(0).toLowerCase()}${field.slice(1)}.`,
    errMismatch: "Mật khẩu mới và mật khẩu xác nhận không giống nhau. Hãy nhập cùng một mật khẩu mới ở cả hai ô.",
    errCurrent: "Mật khẩu hiện tại không đúng. Hãy nhập mật khẩu bạn vừa dùng để đăng nhập.",
    errRejected: (reason: string) => `Mật khẩu mới không được chấp nhận. ${reason}`,
    errRejectedUnexplained: "Mật khẩu mới không được chấp nhận. Hãy chọn mật khẩu khác rồi thử lại.",
    errRefused: "Máy chủ thi từ chối đổi mật khẩu của tài khoản này. Hãy liên hệ quản trị viên hoặc bộ phận hỗ trợ thi.",
    errNetwork: "Không kết nối được máy chủ, nên mật khẩu chưa được đổi. Hãy kiểm tra kết nối rồi thử lại.",
    errServer: "Tạm thời chưa đổi được mật khẩu, nên mật khẩu chưa được đổi. Vui lòng thử lại.",
  },

  confirm: {
    availabilityError: "Không kiểm tra được tình trạng bài thi",
    availabilityIncomplete: "Một số bước kiểm tra tình trạng bài thi bị lỗi. Hãy thử lại để kiểm tra lại.",
    retryAvailability: "Thử lại",
    waitingCheckIn: "Đang chờ điểm danh",
    absent: "Đã ghi nhận vắng mặt",
    blocked: "Không được vào thi",
    waitingOpen: "Đang chờ mở bài thi",
    resume: "Làm tiếp bài thi",
    pageTitle: pageTitle("Xác nhận bài thi"),
    titleOne: "Đây có phải bài thi của bạn?",
    leadOne: "Hãy kiểm tra môn học, phòng và chỗ ngồi. Nếu đúng, hãy nhấn Xác nhận.",
    titleSeveral: "Chọn bài thi của bạn",
    leadSeveral:
      "Bạn đang có nhiều hơn một bài thi. Hãy chọn bài bạn đang thi, kiểm tra phòng và chỗ ngồi, rồi nhấn Xác nhận.",
    legend: "Các bài thi của bạn lúc này",
    action: "Xác nhận",
    confirming: "Đang xác nhận…",
    statusOne: "Bạn có một bài thi lúc này.",
    availabilityUpdated: "Đã cập nhật tình trạng bài thi.",
    statusSeveral: "Dùng các phím mũi tên để chọn.",
    notYours: "Không phải bài thi, phòng hoặc chỗ ngồi của bạn? Hãy báo giảng viên trước khi tiếp tục.",
    availableNow: "Đang mở",
    scheduled: "Đã lên lịch",
    opensAt: (time: string) => `Mở điểm danh lúc ${time}`,
    finished: "Đã kết thúc",
    examTitle: (examName: string, subjectName: string) =>
      [examName, subjectName].filter(Boolean).join(" · "),
    when: (date: string, start: string, end: string, minutes: number | null) =>
      [date, `${start} » ${end}`, minutes === null ? "" : `${minutes} phút`].filter(Boolean).join(" · "),
    speakOne: (subject: string, exam: string, start: string, end: string, room: string, seat: string) =>
      `Đây có phải bài thi của bạn? ${[subject, exam].filter(Boolean).join(" ")}, hôm nay, từ ${start} đến ${end}, phòng ${room}, chỗ ngồi ${seat}. Nhấn Ctrl+Enter để xác nhận.`,
    speakSeveral: "Chọn bài thi của bạn. Dùng các phím mũi tên để chọn, rồi nhấn Ctrl+Enter để xác nhận.",
    option: (subject: string, exam: string, start: string, end: string, room: string, seat: string) =>
      `${[subject, exam].filter(Boolean).join(" ")}, từ ${start} đến ${end}, phòng ${room}, chỗ ngồi ${seat}`,
  },

  noExam: {
    title: "Hiện không có bài thi nào",
    lead: "Nếu bạn phải thi trong phòng này lúc này, hãy hỏi giảng viên. Giảng viên sẽ liên hệ cán bộ khảo thí.",
    next: (exam: string, date: string, time: string) => `Bài thi tiếp theo của bạn: ${exam}, ngày ${date} lúc ${time}.`,
    noMore: "Không tìm thấy bài thi nào bạn được dự lúc này.",
    status: "Hiện không có gì để thi.",
  },

  checkIn: {
    pageTitle: pageTitle("Chờ điểm danh"),
    title: "Chờ điểm danh",
    absentTitle: "Bạn đã bị ghi nhận vắng mặt",
    blockedTitle: "Bạn chưa vào thi được",
    lead: "Giảng viên sẽ đến chỗ ngồi để điểm danh cho bạn. Bạn không cần làm gì: ứng dụng sẽ tự chuyển tiếp.",
    blockedLead: "Hãy liên hệ giám thị trong phòng. Nếu giám thị thay đổi, ứng dụng sẽ tự chuyển bạn sang bước tiếp theo.",
    msg11: "Bạn chưa được điểm danh.",
    checkedIn: "Bạn đã được điểm danh. Bài thi sẽ bắt đầu khi được mở.",
    msg12: "Bạn đã được điểm danh. Bài thi sẽ bắt đầu khi được mở. Tiếp theo, hãy kiểm tra camera và loa.",
    action: "Đang chờ điểm danh",
    blockedAction: "Không được vào thi",
    chooseAnother: "Chọn bài thi khác",
  },

  devices: {
    pageTitle: pageTitle("Kiểm tra thiết bị"),
    title: "Kiểm tra camera, micrô và loa",
  },

  start: {
    pageTitle: pageTitle("Chờ bài thi"),
    titleWaiting: "Đang chờ mở bài thi",
    titleOpening: "Đang mở bài thi…",
    titleError: "Không xác nhận được phiên thi của bạn",
    titleReview: "Xem lại quy định thi",
    review: "Hãy đọc quy định thi bên dưới. Máy tính này đã được kiểm tra giúp bạn. Sau đó nhấn Vào thi.",
    reviewAction: "Vào thi",
    titleInvigilator: "Hãy gặp giám thị",
    titleExamProblem: "Bài thi này đang có vấn đề",
    retryRefused: "Thử lại",
    seeInvigilator: "Gặp giám thị",
    waiting: "Đang chờ giảng viên",
    retry: "Thử kết nối lại",
    scheduledStart: "Giờ bắt đầu theo lịch",
    scheduledEnd: "Giờ kết thúc theo lịch",
    lead: (exam: string) => `${exam}.`,
    msg29: "Bạn đã được điểm danh. Thiết bị đã sẵn sàng, và bài thi sẽ bắt đầu khi được mở.",
    msg30: "Bài thi đã mở. Đang tự động mở bài thi của bạn…",
    msg13: (minutes: number) => `Bài thi đã bắt đầu. Bạn có ${minutes} phút.`,
    examOpen: "Bài thi",
    open: "Đang mở",
    shiftEnds: (time: string) => `Ca thi kết thúc lúc ${time}`,
    timeYouHave: "Thời gian làm bài",
    timeOf: (total: number, end: string) => `trên ${total} · kết thúc lúc ${end}`,
    questions: "Câu hỏi",
    shownWhenOpen: "Hiện khi mở bài thi",
    input: "Cách nhập",
    inputGestures: "Cử chỉ tay + bàn phím",
    inputKeyboard: "Chỉ bàn phím",
    keysTitle: "Các phím trong bài thi",
    keys: [
      { keys: "Ctrl + 1–4", label: "Chọn A đến D" },
      { keys: "Ctrl + ← / →", label: "Câu trước, câu sau" },
      { keys: "Ctrl + 5", label: "Nghe lại" },
      { keys: "Ctrl + Enter", label: "Xác nhận câu trả lời" },
      { keys: "Ctrl + Shift + Enter", label: "Nộp bài" },
    ],
    starting: "Đang mở bài thi…",
    errStart:
      "Không xác nhận được bài thi của bạn. Có thể không kết nối được máy chủ thi. Hãy kiểm tra kết nối rồi thử lại. Phiên thi đang có sẽ được khôi phục trước khi yêu cầu bắt đầu lại.",
    refused: {
      EXAM_NOT_OPEN:
        "Bài thi chưa được mở. Vui lòng chờ tại đây. Khi bài thi được mở, bạn sẽ xem lại quy định thi và kết quả kiểm tra máy tính trước khi vào thi.",
      ACTIVITY_CONSENT_REQUIRED:
        "Máy chủ thi cần bạn đồng ý với việc ghi lại hoạt động trong bài thi trước khi bắt đầu.",
      RECORDING_CONSENT_REQUIRED:
        "Đã có sự đồng ý ghi hình camera của bạn, nhưng máy chủ thi vẫn chưa cho bắt đầu bài thi. Hãy gặp giám thị, rồi thử lại.",
      CHECK_IN_REQUIRED:
        "Bạn chưa được điểm danh tại một chỗ ngồi hợp lệ. Hãy gặp giám thị để được điểm danh, rồi thử lại.",
      CAMERA_REQUIRED_UNAVAILABLE:
        "Bài thi này cần chỗ ngồi có camera, nhưng chỗ của bạn không có. Hãy gặp giám thị để được chuyển sang chỗ có camera, rồi thử lại.",
      ENTRY_WINDOW_CLOSED: "Đã quá thời gian được phép bắt đầu bài thi này. Hãy gặp giám thị.",
      EXAM_UNAVAILABLE: "Bài thi này không dành cho lớp bạn đăng ký. Hãy gặp giám thị.",
      PAPER_UNAVAILABLE:
        "Bài thi này chưa bắt đầu được vì chưa có đề thi. Đây là lỗi của bài thi, không phải do bạn hay máy tính này. Hãy báo cho giám thị.",
      TIMING_CONFIGURATION_CONFLICT:
        "Bài thi này chưa bắt đầu được vì thời gian làm bài dài hơn thời gian còn lại của ca thi. Đây là lỗi thiết lập bài thi, không phải do bạn hay máy tính này. Hãy báo cho giám thị.",
      INVALID_RECORDING_POLICY:
        "Bài thi này chưa bắt đầu được vì cài đặt ghi hình camera không hợp lệ. Đây là lỗi thiết lập bài thi, không phải do bạn hay máy tính này. Hãy báo cho giám thị.",
    },
    errNotStartable: "Bài thi chưa mở. Vui lòng chờ.",
  },

  gestureUpdate: {
    pageTitle: pageTitle("Cập nhật cài đặt cử chỉ tay"),
    title: "Cập nhật cài đặt cử chỉ tay",
    leadChanged: "Trường của bạn đã thay đổi cài đặt cử chỉ tay. Hãy cập nhật trên máy tính này trước khi tiếp tục.",
    leadFirst: "Máy tính này chưa có cài đặt cử chỉ tay của trường bạn. Hãy cập nhật trước khi tiếp tục.",
    summaryTitle: "Cài đặt mới",
    version: (version: number) => `Phiên bản ${version}`,
    off: "Cử chỉ tay đang tắt. Bạn sẽ dùng bàn phím.",
    on: "Cử chỉ tay đang bật. Bàn phím vẫn luôn dùng được.",
    none: "Chưa có cử chỉ nào được thiết lập.",
    binding: (gestureCode: string, actionCode: string) => {
      const action = codeName(actionCode);
      return `${codeName(gestureCode)}: ${action.charAt(0).toUpperCase()}${action.slice(1)}`;
    },
    status: "Nhấn Ctrl+Enter để cập nhật.",
    action: "Cập nhật",
  },

  consent: {
    pageTitle: pageTitle("Những gì bài thi này ghi lại"),
    title: "Những gì bài thi này ghi lại",
    lead: {
      both: "Trong bài thi này, ứng dụng ghi lại những gì diễn ra trên máy tính này và ghi hình camera của bạn. Hãy đọc những gì được ghi lại, rồi nhấn Tôi đồng ý.",
      activity: "Trong bài thi này, ứng dụng ghi lại những gì diễn ra trên máy tính này. Hãy đọc những gì được ghi lại, rồi nhấn Tôi đồng ý.",
      recording: "Bài thi này ghi hình camera của bạn. Hãy đọc những gì được ghi lại, rồi nhấn Tôi đồng ý.",
    },
    activityTitle: "Hoạt động trên máy tính này",
    activity: [
      "Khi ứng dụng thi khởi động, khôi phục và đóng",
      "Bạn mở câu hỏi nào và khi nào câu trả lời thay đổi (chỉ thời điểm, không ghi nội dung bạn gõ)",
      "Khi cửa sổ bài thi mất tiêu điểm, bị thu nhỏ hoặc thoát toàn màn hình",
      "Các phím tắt, và các lần thử sao chép, cắt hoặc dán",
      "Khi một ứng dụng khác hiện lên trước, và khi các ứng dụng được theo dõi bắt đầu hoặc dừng",
      "Khi mất và có lại mạng hoặc camera",
    ],
    recordingTitle: "Camera của bạn",
    recording: "Camera của bạn, trong suốt thời gian bài thi mở. Không ghi gì trước khi bài thi bắt đầu.",
    camera: {
      Block: "Bạn cần camera hoạt động để làm bài thi này. Nếu camera ngừng trong lúc thi, hãy cứ làm bài tiếp: giám thị sẽ được báo ngay.",
      AllowWithFlag: "Nếu camera ngừng hoạt động, bạn vẫn làm bài tiếp được, và giám thị sẽ được báo.",
      Allow: "Nếu camera ngừng hoạt động, bạn vẫn làm bài tiếp được.",
    },
    kept: (days: number) => `Được lưu ${days} ngày sau khi ca thi kết thúc.`,
    whoTitle: "Ai có thể xem",
    who: "Các giảng viên được phân công coi thi bài thi này, và cán bộ khảo thí.",
    decline: "Nếu bạn không đồng ý, đừng nhấn Tôi đồng ý. Hãy báo giám thị, vì bài thi không thể bắt đầu nếu thiếu sự đồng ý này.",
    loading: "Đang kiểm tra những gì bài thi này ghi lại…",
    status: "Hãy đọc những gì được ghi lại, rồi nhấn Ctrl+Enter để đồng ý.",
    changed: "Thông báo ghi hình camera đã được cập nhật. Hãy đọc lại, rồi nhấn Ctrl+Enter để đồng ý.",
    accepting: "Đang lưu sự đồng ý của bạn…",
    agree: "Tôi đồng ý",
    checking: "Đang kiểm tra…",
    saving: "Đang lưu…",
    retry: "Thử lại",
    errLoad: "Không tải được thông tin về những gì bài thi này ghi lại. Hãy kiểm tra kết nối rồi thử lại.",
    errAccept: "Không lưu được sự đồng ý của bạn. Hãy kiểm tra kết nối rồi thử lại.",
    errBlocked: {
      ACTIVITY_NOT_FOUND: "Không tìm thấy thông tin dự thi của bạn trong bài thi này. Hãy gặp giám thị.",
      ACTIVITY_FORBIDDEN: "Tài khoản của bạn không thể đồng ý ghi lại hoạt động cho bài thi này. Hãy gặp giám thị.",
      ACTIVITY_NOT_ALLOWED: "Hiện chưa thể đồng ý ghi lại hoạt động cho bài thi này. Hãy gặp giám thị.",
      ACTIVITY_CONSENT_LOCKED: "Bài thi của bạn đã bắt đầu, nên không thể thay đổi việc ghi lại hoạt động nữa. Hãy gặp giám thị.",
      RECORDING_NOT_FOUND: "Không tìm thấy thông tin dự thi của bạn trong bài thi này. Hãy gặp giám thị.",
      RECORDING_FORBIDDEN: "Tài khoản của bạn không thể đồng ý ghi hình camera cho bài thi này. Hãy gặp giám thị.",
      RECORDING_NOT_ALLOWED: "Hiện chưa thể đồng ý ghi hình camera cho bài thi này. Hãy gặp giám thị.",
      CONSENT_LOCKED: "Bài thi của bạn đã bắt đầu, nên không thể thay đổi sự đồng ý ghi hình camera nữa. Hãy gặp giám thị.",
    },
  },

  ended: {
    pageTitle: pageTitle("Bài thi đã kết thúc"),
    title: {
      shiftEnded: "Bài thi này đã kết thúc",
      cancelled: "Bài thi này đã bị huỷ",
      submitted: "Bạn đã hoàn thành bài thi",
      checkedOut: "Bạn đã được xác nhận rời phòng thi",
      unavailable: "Bài thi này không khả dụng",
    },
    lead: "Hãy liên hệ giảng viên trong phòng.",
    checkedOutLead: "Bây giờ bạn có thể đăng xuất.",
    status: "Không còn việc gì cần làm ở đây.",
  },

  checkOut: {
    label: "Rời phòng thi",
    waiting: "Hãy ngồi tại chỗ. Giảng viên sẽ xác nhận cho bạn rời phòng thi.",
    checkedOut: "Giảng viên đã xác nhận cho bạn rời phòng. Bây giờ bạn có thể đăng xuất.",
    checkAgain: "Kiểm tra lại",
  },

  entryMessages: {
    EXAM_CHECK_IN_REQUIRED: "Bạn chưa được điểm danh.",
    STUDENT_ABSENT: "Bạn đã bị ghi nhận vắng mặt ở bài thi này. Hãy liên hệ giảng viên trong phòng.",
    EXAM_WAITING_FOR_OPEN: "Bạn đã được điểm danh. Vui lòng chờ bài thi được mở.",
    EXAM_READY_TO_START: "Bài thi đã mở. Bạn có thể bắt đầu ngay.",
    EXAM_IN_PROGRESS: "Bạn có một bài thi đang làm dở. Phiên thi đang được khôi phục.",
    EXAM_SUBMITTED: "Bạn đã nộp bài thi. Vui lòng chờ giảng viên xác nhận cho bạn rời phòng.",
    EXAM_CHECKED_OUT: "Bạn đã được xác nhận rời phòng thi.",
    EXAM_SEAT_UNAVAILABLE: "Chỗ ngồi của bạn hiện không dùng được. Hãy liên hệ giảng viên trong phòng.",
    EXAM_OPEN_STATE_INVALID: "Bài thi chưa được mở đúng cách. Hãy liên hệ giảng viên trong phòng.",
    EXAM_UNAVAILABLE: "Bài thi này hiện không khả dụng.",
    entryNotYet: (time: string) => `Bài thi đã mở, nhưng bạn chỉ bắt đầu được từ ${time}. Ứng dụng sẽ tự chuyển tiếp.`,
    entryClosed: "Đã hết thời gian bắt đầu bài thi này. Hãy liên hệ giảng viên trong phòng.",
    blockedUnknown: "Bạn chưa vào được bài thi này lúc này.",
  },
};

// ── Device check (FR-37) ───────────────────────────────────────────────────────────────────────────────────────────

/** The exam service's gesture and action codes in words; a code not listed is spelled out as in English. */
const codeWords: Record<string, string> = {
  OPEN_PALM: "Bàn tay mở",
  CLOSED_FIST: "Nắm tay",
  THUMB_UP: "Ngón cái hướng lên",
  THUMB_DOWN: "Ngón cái hướng xuống",
  TWO_FINGERS: "Hai ngón tay",
  ONE_FINGER: "Một ngón tay",
  NEXT_QUESTION: "câu tiếp theo",
  PREVIOUS_QUESTION: "câu trước",
  NEXT_ITEM: "điều khiển tiếp theo",
  PREVIOUS_ITEM: "điều khiển trước",
  TOGGLE_OPTION_A: "chọn phương án A",
  TOGGLE_OPTION_B: "chọn phương án B",
  TOGGLE_OPTION_C: "chọn phương án C",
  TOGGLE_OPTION_D: "chọn phương án D",
  READ_FOCUSED_CONTENT: "đọc nội dung đang chọn",
  TOGGLE_AUDIO_PLAYBACK: "tạm dừng hoặc phát bản ghi âm",
  SUBMIT_REQUESTED: "nộp bài",
  OPTIONS: "mở Tuỳ chọn",
};
const codeName = (code: string): string => {
  if (codeWords[code]) return codeWords[code];
  const words = code.toLowerCase().replaceAll("_", " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

type GestureSetupArg = Parameters<DesktopStrings["deviceCheck"]["gestureNotices"]>[0];

function gestureNotices(setup: GestureSetupArg): string[] {
  if (!setup) return [];
  if (setup.source === "defaults")
    return ["Không tải được cài đặt cử chỉ tay của trường, nên đang dùng cài đặt cử chỉ có sẵn. Bàn phím vẫn dùng bình thường."];
  return setup.ignored.map(({ gestureCode, actionCode, reason }) => reason === "gesture"
    ? `${codeName(gestureCode)} được đặt để ${codeName(actionCode)}, nhưng máy tính này không nhận ra cử chỉ đó. Hãy dùng bàn phím cho việc này.`
    : reason === "reserved"
      ? `${codeName(gestureCode)} được đặt để ${codeName(actionCode)}, nhưng nắm tay giữ trong 5 giây dùng để nộp bài, nên không làm việc khác. Hãy dùng bàn phím cho việc này.`
      : `${codeName(gestureCode)} được đặt để ${codeName(actionCode)}, nhưng trình làm bài thi này không có chức năng đó. Hãy dùng bàn phím cho việc này.`);
}

type CameraReason = Parameters<DesktopStrings["deviceCheck"]["cameraReason"]>[0];
type CameraRuleArg = Parameters<DesktopStrings["deviceCheck"]["cameraError"]>[1];

const cameraReasonText: Record<CameraReason, string> = {
  "no-camera": "Không tìm thấy camera",
  "no-image": "Không có hình ảnh",
  "no-person": "Không thấy người",
  "multiple-persons": "Có nhiều hơn một người",
};

const cameraOk = "Camera hoạt động. Bạn đang ở trong khung hình.";
const handNotDetected = "Không nhận thấy bàn tay. Đã chuyển sang nhập bằng bàn phím.";

const deviceCheck: Vi<"deviceCheck"> = {
  pageTitle: "Kiểm tra thiết bị — LearnAble",
  waitingPageTitle: "Chờ bài thi — LearnAble",

  intro:
    "Màn hình này kiểm tra camera, micrô và loa của bạn. Hãy ngồi đối diện màn hình. Đang kiểm tra camera. Nhấn Ctrl+5 bất cứ lúc nào để nghe tình trạng kiểm tra.",
  checkingCamera: "Đang kiểm tra camera, vui lòng chờ.",
  cameraOk,
  handNotDetected,
  cameraSkipped: (rule: CameraRuleArg): string =>
    `Tiếp tục mà không có camera. Đã chuyển sang nhập bằng bàn phím.${rule === "flag" ? " Giám thị sẽ được báo." : ""}`,
  gestureNotices,
  cameraResult: (gestureAvailable: boolean, setup: GestureSetupArg): string => [
    cameraOk,
    ...(gestureAvailable || setup?.settings.enabled === false ? [] : [handNotDetected]),
    ...gestureNotices(setup),
  ].join(" "),
  cameraError: (reason: CameraReason, rule: CameraRuleArg): string =>
    `Camera có vấn đề. ${cameraReasonText[reason]}. Hãy kiểm tra webcam và ngồi đối diện màn hình, rồi nhấn Ctrl+Enter để thử lại. ${{
      required: "Bài thi này cần camera hoạt động. Nếu vẫn không được, hãy giơ tay gọi giám thị.",
      flag: "Bạn cũng có thể chọn Tiếp tục không có camera: giám thị sẽ được báo.",
      optional: "Bạn cũng có thể chọn Tiếp tục không có camera.",
    }[rule]}`,
  sayName: "Bây giờ hãy nói họ và tên của bạn, để kiểm tra micrô.",
  micOk: "Micrô hoạt động.",
  micQuiet:
    "Không nghe thấy bạn qua micrô. Hãy kiểm tra micrô không bị tắt tiếng, hoặc chọn micrô khác. Micrô vẫn tiếp tục nghe trong lúc kiểm tra loa.",
  micNone: "Không tìm thấy micrô. Bạn vẫn làm bài thi được; giảng viên sẽ được báo.",
  soundQuestion: (output?: string): string =>
    `Đang phát âm thanh thử${output ? ` trên ${output}` : ""}. Nếu bạn nghe thấy, hãy nhấn Ctrl+Enter để tiếp tục. Nếu không, nhấn Ctrl+2. Nhấn Ctrl+3 để phát lại.`,
  noOutput:
    "Không tìm thấy thiết bị phát âm thanh. Hãy cắm tai nghe và nhấn Ctrl+Enter để kiểm tra lại. Nếu vẫn không được, hãy giơ tay gọi giảng viên.",
  allOutputsTried: (total: number): string =>
    `Không nghe thấy âm thanh trên cả ${total} thiết bị phát. Hãy kiểm tra tai nghe đã cắm và âm lượng đã bật, rồi nhấn Ctrl+3 để phát lại. Nếu vẫn không nghe thấy gì, hãy giơ tay gọi giảng viên.`,
  deviceSwitch: (label: string, index: number, total: number): string => `${label}, ${index} trên ${total}.`,
  cameraReason: (reason: CameraReason): string => cameraReasonText[reason],

  ui: {
    topbar: {
      candidate: { id: "[MÃ SINH VIÊN]", name: "[HỌ TÊN SINH VIÊN]" },
      connected: "Đã kết nối",
      examMeta: "[Tên bài thi] · [Giờ ca thi]",
      deviceCheck: "Kiểm tra thiết bị",
      waiting: "Màn hình chờ",
    },
    title: "Kiểm tra camera, micrô và loa",
    lead: "Hãy ngồi đối diện màn hình và nói tên của bạn. Khi nghe thấy âm thanh thử, hãy chọn Có, tôi nghe thấy.",
    devicesLabel: "Kết quả kiểm tra thiết bị",
    status: {
      checking: "Đang kiểm tra…",
      working: "Hoạt động",
      problem: "Có vấn đề",
      waiting: "Đang chờ",
      listening: "Đang nghe",
      notHeard: "Chưa nghe thấy",
      notFound: "Không tìm thấy",
      skipped: "Đã bỏ qua",
      question: "Câu trả lời của bạn",
    },
    camera: {
      label: "Camera",
      previewLabel: "Hình ảnh trực tiếp từ camera",
      checking: "Đang kiểm tra bạn có ở trong khung hình.",
      ok: "Bạn đang ở trong khung hình.",
      problem: (reason: CameraReason, attempt: number) => `${cameraReasonText[reason]}. Lần thử ${attempt}.`,
      fix: "Hãy kiểm tra dây webcam và bỏ vật che camera, ngồi một mình trước màn hình, rồi thử lại.",
      skipped: (rule: CameraRuleArg) =>
        rule === "flag" ? "Không có camera. Bạn trả lời bằng bàn phím, và giám thị được báo." : "Không có camera. Bạn trả lời bằng bàn phím.",
      required: "Bài thi này cần camera hoạt động. Nếu vẫn không được, hãy giơ tay gọi giám thị.",
      continueWithout: "Tiếp tục không có camera",
      gestureSettings: "Cài đặt cử chỉ",
      input: "Trả lời bằng:",
      inputGesture: "Cử chỉ tay hoặc bàn phím.",
      inputKeyboard: "Bàn phím. Không dùng được cử chỉ tay.",
      inputGesturesOff: "Bàn phím. Trường của bạn đã tắt cử chỉ tay.",
    },
    mic: {
      label: "Micrô",
      waiting: "Bắt đầu sau khi kiểm tra camera.",
      listening: "Hãy nói họ và tên của bạn.",
      ok: "Đã nghe thấy bạn.",
      quiet: "Không nghe thấy bạn. Hãy kiểm tra micrô không bị tắt tiếng, hoặc chọn micrô khác.",
      none: "Không tìm thấy micrô. Bạn vẫn làm bài thi được; hãy báo giảng viên.",
      inputLevel: "Mức âm lượng vào",
      levelQuiet: "Quá nhỏ",
      levelOk: "Vừa đủ",
      levelLoud: "Quá to",
    },
    speaker: {
      label: "Loa",
      waiting: "Âm thanh thử sẽ phát sau khi kiểm tra micrô.",
      question: (output: string) => `Bạn có nghe thấy âm thanh thử trên ${output} không?`,
      allTried:
        "Không nghe thấy trên thiết bị phát nào. Hãy cắm tai nghe thật chặt và tăng âm lượng, rồi phát lại âm thanh. Vẫn không nghe thấy? Hãy giơ tay gọi giảng viên.",
      none: "Không tìm thấy thiết bị phát âm thanh. Hãy cắm tai nghe, rồi kiểm tra lại.",
      playAgain: "Phát lại âm thanh",
      notHeard: "Không, tôi không nghe thấy",
    },
    actions: {
      checking: "Đang kiểm tra camera…",
      retryCamera: "Thử lại camera",
      rescanOutputs: "Kiểm tra lại loa",
      playSound: "Phát âm thanh thử",
      heard: "Có, tôi nghe thấy",
    },
    hints: {
      label: "Phím tắt",
      repeat: "Nghe lại tình trạng",
    },
    fallbackNames: { camera: "Camera", microphone: "Micrô", speaker: "Loa" },
  },

  waiting: {
    title: "Chờ bài thi",
    examName: "[Tên bài thi]",
    subjectLabel: "Môn học",
    subjectValue: "[Mã môn — Tên môn]",
    shiftLabel: "Ca thi",
    shiftValue: "[Ngày] · [Giờ bắt đầu – kết thúc]",
    roomLabel: "Phòng",
    roomValue: "[Phòng]",
    seatLabel: "Chỗ ngồi",
    seatValue: "[Số chỗ ngồi]",
    status: "Bạn đã được điểm danh. Bài thi sẽ bắt đầu khi được mở.",
    repeat: "Nghe lại tình trạng",
  },
};

// ── Exam rules and computer check (preflight) ──────────────────────────────────────────────────────────────────────

const preflight: Vi<"preflight"> = {
  refusals: {
    ineligible: "Bạn chưa vào được bài thi này lúc này. Hãy hỏi giám thị.",
    "not-found": "Bạn không có tên trong bài thi này. Hãy hỏi giám thị.",
    unauthorized: "Phiên đăng nhập của bạn đã kết thúc. Hãy đăng nhập lại.",
    unavailable: "Không kết nối được máy chủ thi. Hãy thử lại.",
  },
  checkNames: {
    "input-restrictions": "Chặn phím tắt chuyển ứng dụng",
    "vm-detection": "Kiểm tra máy ảo",
    "forbidden-applications": "Ứng dụng bị cấm",
    "capture-exclusion": "Chống chụp màn hình",
    "clipboard-clear": "Xoá bộ nhớ tạm",
  },
  title: "Quy định thi",
  rules: {
    clipboardKept: "Bộ nhớ tạm của bạn được giữ nguyên.",
    clipboardCleared: "Bộ nhớ tạm sẽ bị xoá khi bạn vào thi. Hãy sao chép những gì cần trước.",
    copyPasteArranged: "Sao chép và dán theo đúng sắp xếp đã được duyệt cho bạn.",
    copyPasteOff: "Không được sao chép và dán trong lúc thi.",
    capture: "Công cụ chụp và quay màn hình của Windows không ghi lại được bài thi. Chụp ảnh bằng điện thoại thì không bị chặn.",
    doNotDisturb: "Hãy bật chế độ Không làm phiền của Windows để chặn thông báo bật lên từ các ứng dụng khác.",
    closeApps: (apps: readonly string[]) => `Hãy đóng các ứng dụng này trước: ${apps.join(", ")}.`,
    assistiveTools: (tools: readonly string[]) => `Bạn được dùng: ${tools.join(", ")}.`,
    leaveEarly: "Muốn rời bài thi sớm, hãy hỏi giám thị.",
    emergencyExit: "Thoát khẩn cấp: Ctrl+Alt+Shift+F12 thoát ngay. Câu trả lời chưa lưu có thể bị mất. Thoát không nộp bài thi.",
  },
  computerCheck: "Kiểm tra máy tính",
  checking: "Đang kiểm tra máy tính này…",
  passed: (passed: number, total: number) => `Đạt ${passed} trên ${total} mục kiểm tra.`,
  fixThese: "Hãy khắc phục các mục này, rồi kiểm tra lại:",
  reducedIntro: "Không có trên máy tính này. Bạn vẫn vào thi được:",
  checkAgain: "Kiểm tra lại",
  agree: "Khi vào thi, bạn đồng ý với các quy định này.",
  enter: "Vào thi",
  previewCheckAgain: "Kiểm tra lại (xem trước)",
  checkFailed: "Không kiểm tra được máy tính này. Hãy thử lại.",
  previewChecked: "Đã kiểm tra lại. Bản xem trước này không bắt đầu bài thi.",
  noLongerPass: "Một số mục kiểm tra không còn đạt. Hãy kiểm tra lại máy tính này.",
  expired: "Kết quả kiểm tra đã hết hạn. Hãy kiểm tra lại máy tính này.",
  cannotEnterYet: (blocking: number) => `Bạn chưa vào thi được. Có ${blocking} mục kiểm tra cần xử lý.`,
  ready: "Máy tính này đã sẵn sàng.",
  readyToEnter: "Máy tính này đã sẵn sàng. Nhấn Vào thi để bắt đầu.",
  foundApps: (name: string, detail: string) => `${name}: ${detail}`,
  found: (name: string) => `${name}: phát hiện có. Hãy hỏi giám thị.`,
  notChecked: (name: string) => `${name}: không kiểm tra được.`,
  notWorking: (name: string) => `${name}: không hoạt động.`,
  signInFirst: "Hãy đăng nhập trước khi vào phiên thi được bảo vệ.",
  policySignIn: "Hãy đăng nhập trước khi xem quy định",
  returnToSignIn: "Quay lại đăng nhập",
  invalidLink: "Liên kết lịch thi này không hợp lệ. Hãy quay lại danh sách bài thi và chọn lại lịch thi.",
  returnToPreparation: "Quay lại bước chuẩn bị thi",
};

const examEntry: Vi<"examEntry"> = {
  blocked: "Chưa làm bài được cho đến khi xác minh xong việc vào phiên thi được bảo vệ. Khi khôi phục bài đang làm, giờ kết thúc ban đầu được giữ nguyên.",
  recoveryHint: "Dùng khôi phục khẩn cấp nếu cần. Sau khi gỡ hạn chế, hãy khởi động lại ứng dụng; ứng dụng sẽ đọc lại bài làm từ máy chủ thi trước khi bạn làm tiếp.",
};

// ── Device protection (main process) ───────────────────────────────────────────────────────────────────────────────

const vmLimits = "Đây chỉ là cách nhận biết có giới hạn: có thể đánh giá sai một số máy và có thể bị qua mặt.";

const deviceProtection: Vi<"deviceProtection"> = {
  notImplemented: "Không có: chưa được xây dựng. Mức bảo vệ chưa được xác minh.",
  input: {
    notInstalled: "Không cài được chức năng chặn phím tắt trên máy này, nên việc chuyển ứng dụng thông thường không bị hạn chế.",
    notVerified: "Không xác minh được chức năng chặn phím tắt, nên không loại trừ được việc chuyển ứng dụng thông thường.",
    applied: "Các phím tắt chuyển ứng dụng thông thường bị chặn trong phiên này.",
    notApplied: "Không áp dụng được chức năng chặn phím tắt; việc chuyển ứng dụng thông thường không bị hạn chế.",
  },
  processes: {
    forbidden: (apps: readonly string[]) =>
      `Hãy tự đóng ${apps.join(", ")}, rồi kiểm tra lại. Ứng dụng thi không đóng ứng dụng giúp bạn.`,
    unverified: (apps: readonly string[]) =>
      `${apps.join(", ")} có vẻ đang chạy nhưng không xác minh được. Hãy đóng nó, rồi kiểm tra lại.`,
    uninspectable: "Danh sách có một ứng dụng mà máy này không kiểm tra được, nên không loại trừ được ứng dụng đó.",
    noneFound: "Không tìm thấy ứng dụng bị cấm nào trong các tên được liệt kê. Chỉ các tên đó được kiểm tra; ứng dụng không có trong danh sách thì không được kiểm tra.",
    noneListed: "Không có ứng dụng bị cấm nào được liệt kê.",
    failed: "Việc kiểm tra ứng dụng bị lỗi, nên không loại trừ được các ứng dụng bị cấm.",
  },
  surfaces: {
    notApplied: "Không áp dụng được; mức bảo vệ bị giảm.",
    clipboardNotCleared: "Quy định không yêu cầu xoá bộ nhớ tạm.",
    notifications: "Thông báo của ứng dụng bị chặn và quyền thông báo trên web bị từ chối. Bạn tự bật chế độ Không làm phiền của Windows và xử lý các lớp phủ của hệ thống.",
    captureUnavailable: "Máy này không hỗ trợ chặn chụp nội dung của Windows. Ứng dụng không hạn chế được việc chụp và quay màn hình.",
    clipboardClearable: "Bộ nhớ tạm hiện tại có thể được xoá một lần khi vào thi. Việc này không hoàn tác được. Lịch sử bộ nhớ tạm và bản sao trên đám mây không bị thay đổi hay xoá.",
    clipboardNotClearable: "Không xoá được bộ nhớ tạm trên máy này.",
  },
  vm: {
    detected: (indicators: number) =>
      `Máy này có vẻ là máy ảo (${indicators} dấu hiệu), điều bài thi này không cho phép. ${vmLimits} Nếu có nhầm lẫn, hãy báo giám thị.`,
    incomplete: `Một số bước kiểm tra máy ảo chưa hoàn tất, nên chưa loại trừ được máy ảo. ${vmLimits}`,
    notDetected: `Không tìm thấy dấu hiệu máy ảo nào đã biết. ${vmLimits} Điều này không chứng minh máy chưa bị can thiệp.`,
    unavailable: `Không chạy được bước kiểm tra máy ảo, nên chưa loại trừ được máy ảo. ${vmLimits}`,
  },
};

// ── Exam player ────────────────────────────────────────────────────────────────────────────────────────────────────
// Web terms: "Câu 3 trên 10", "phương án" (option), "Trắc nghiệm", "Tự luận", "Lập trình (C)", "Thời gian còn lại".

/** Numbers grouped the Vietnamese way: 1.000. */
const num = (value: number) => value.toLocaleString("vi-VN");

type SubmissionOutcome = Parameters<DesktopStrings["examPlayer"]["receipt"]["outcome"]>[1];

const examPlayer: Vi<"examPlayer"> = {
  audioGroup: "Âm thanh câu hỏi",
  playQuestionAudio: "Phát âm thanh câu hỏi (Ctrl+5)",
  playScenarioAudio: "Phát âm thanh tình huống",
  listenQuestion: "Nghe câu hỏi",
  listenOption: (letter: string) => `Nghe phương án ${letter}`,
  stopAudio: "Dừng âm thanh",
  audioLoading: "Đang tải âm thanh…",
  audioUnavailable: "Không có âm thanh cho mục này. Nội dung chữ trên màn hình là như nhau.",
  readingIntro: (number: number, total: number, kind: string, optionCount: number, answered = false) =>
    `Câu ${number} trên ${total}${answered ? ", đã trả lời" : ""}. ${kind}${optionCount > 0 ? `, ${optionCount} phương án` : ""}.`,
  readingKindSingle: "Trắc nghiệm, chọn một phương án",
  readingKindMultiple: "Trắc nghiệm nhiều đáp án, chọn tất cả phương án đúng",
  readingOption: (letter: string) => `Phương án ${letter}.`,
  readingEnd: (number: number) => `Hết câu ${number}. Nhấn Control Shift 5 để nghe lại.`,
  firstQuestion: "Đây là câu đầu tiên.",
  lastQuestion: "Đây là câu cuối cùng.",
  readOnOpen: "Tự đọc câu hỏi khi mở",
  readOnOpenHint:
    "Mỗi câu trắc nghiệm tự đọc từ đầu đến cuối khi bạn mở: số câu, câu hỏi, rồi từng phương án. Nhấn Esc để dừng. Mặc định bật khi có trình đọc màn hình.",
  singleChoice: "Trắc nghiệm",
  multipleResponse: "Trắc nghiệm nhiều đáp án",
  coding: "Lập trình (C)",
  essay: "Tự luận",
  plantUml: "PlantUML",
  essayWordLimit: (maxWords: number) => `Giới hạn: ${num(maxWords)} từ.`,
  essayWords: (words: number, maxWords: number | null) => {
    if (maxWords === null) return `${num(words)} từ`;
    return words > maxWords
      ? `${num(words)} từ, vượt ${num(words - maxWords)} từ so với giới hạn ${num(maxWords)} từ`
      : `${num(words)} trên ${num(maxWords)} từ`;
  },
  essayLines: (lines: number) => `${num(lines)} dòng`,
  essayOverLimit: (maxWords: number) => `Đã vượt giới hạn ${num(maxWords)} từ. Bạn vẫn có thể viết tiếp.`,
  essayWithinLimit: (maxWords: number) => `Đã trở lại trong giới hạn ${num(maxWords)} từ.`,
  essayTooLong: (maxCharacters: number) =>
    `Câu trả lời đã đạt giới hạn ${num(maxCharacters)} ký tự. Phần chữ vượt quá không được thêm vào.`,
  codingInput: "Đầu vào",
  codingOutput: "Đầu ra",
  codingConstraints: "Ràng buộc",
  codingLimits: (cpuSeconds: number, memoryKb: number) =>
    `Giới hạn: ${cpuSeconds} giây thời gian CPU, ${Math.round(memoryKb / 1024)} MB bộ nhớ.`,
  // Said alone and after "Đã chọn B,", so it does not repeat "Đã chọn".
  selectedCount: (count: number) => (count === 0 ? "chưa có phương án nào được chọn" : `${count} phương án được chọn`),
  invalidQuestions: "Bài thi có câu hỏi không hợp lệ hoặc chưa được hỗ trợ. Hãy tải lại bài thi hoặc nhờ cán bộ khảo thí hỗ trợ.",
  invalidAnswer: "Một câu trả lời đã lưu không khớp với các phương án của bài thi này. Bài làm đã lưu vẫn được giữ. Hãy nhờ cán bộ khảo thí hỗ trợ.",
  cannotClear: "Bài thi này chưa hỗ trợ xoá câu trả lời. Câu trả lời đã lưu vẫn được giữ.",
  entryTimeRemaining: (minutes: number) => `Thời gian còn lại: khoảng ${minutes} phút.`,
  resumedAt: (where: string, minutes: number) =>
    `Đã tiếp tục bài thi ở ${where}. Câu trả lời của bạn được giữ nguyên. Thời gian còn lại: khoảng ${minutes} phút.`,
  resumedQuestion: (number: number) => `câu ${number}`,
  resumedReview: "trang Xem lại",
  controlsHint: "Nhấn F1 để xem các phím tắt và cử chỉ tay.",
  screenSummary: {
    timeLeft: (minutes: number) => `Còn khoảng ${minutes} phút.`,
    lessThanAMinute: "Còn chưa đến một phút.",
    timeUp: "Đã hết giờ. Không sửa được câu trả lời nữa.",
    briefingNext: (button: string) => `Tiếp theo: nút ${button}.`,
    reviewNext: (button: string) => `Nhấn Tab đến một câu để mở câu đó, hoặc đi tiếp đến nút ${button}.`,
  },
  controls: {
    openKey: "F1",
    shortcutActions: {
      nextQuestion: "Câu tiếp theo",
      prevQuestion: "Câu trước",
      optionA: "Chọn phương án A",
      optionB: "Chọn phương án B",
      optionC: "Chọn phương án C",
      optionD: "Chọn phương án D",
      read: "Đọc nội dung đang chọn",
      toggleAudio: "Tạm dừng hoặc phát bản ghi âm của câu hỏi",
      nextItem: "Chuyển đến điều khiển tiếp theo",
      prevItem: "Chuyển đến điều khiển trước",
      activate: "Kích hoạt điều khiển đang chọn",
    },
    gestureActions: {
      next: "Câu tiếp theo",
      prev: "Câu trước",
      confirm: "Chọn phương án kế tiếp",
      optionA: "Chọn phương án A",
      optionB: "Chọn phương án B",
      optionC: "Chọn phương án C",
      optionD: "Chọn phương án D",
      read: "Đọc nội dung đang chọn",
    },
    submitHold: { action: "Nộp bài thi (mở hộp xác nhận)", gesture: "Nắm tay giữ trong 5 giây" },
    gestures: {
      OPEN_PALM: "Bàn tay mở",
      CLOSED_FIST: "Nắm tay",
      THUMB_UP: "Ngón cái hướng lên",
      THUMB_DOWN: "Ngón cái hướng xuống",
      TWO_FINGERS: "Hai ngón tay",
      ONE_FINGER: "Một ngón tay",
    },
    modifiers: { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Windows" },
    keys: {
      ArrowUp: "Mũi tên lên", ArrowDown: "Mũi tên xuống", ArrowLeft: "Mũi tên trái", ArrowRight: "Mũi tên phải",
      PageUp: "Page Up", PageDown: "Page Down", Home: "Home", End: "End", Space: "Phím cách", Enter: "Enter", Escape: "Esc",
      OptionDigits: "1 đến 4",
    },
    replayAudio: "Phát lại bản ghi âm của câu hỏi, hoặc đọc câu hỏi nếu câu đó không có bản ghi âm. Ngoài câu hỏi, cho biết bạn đang ở đâu và bước tiếp theo",
    timeLeft: "Cho biết thời gian còn lại",
    playEveryRecording: "Đọc hết câu hỏi: số câu, nội dung câu hỏi, rồi từng phương án",
    playOptionRecording: "Phát bản ghi âm của một phương án mà không chọn nó (1 cho A đến 4 cho D); khi đang đọc hết câu, nhảy đến phương án đó",
    chooseHeardOption: "Chọn phương án đang được đọc",
    nextQuestionKey: "Ở câu trắc nghiệm, mở câu tiếp theo",
    previousQuestionKey: "Ở câu trắc nghiệm, mở câu trước",
    stopRecording: "Dừng bản ghi âm",
    submitExam: "Nộp bài thi",
    showList: "Hiện hoặc ẩn danh sách này",
    toggleGestures: "Bật hoặc tắt nhập bằng cử chỉ",
    gesturesUnavailable: "Không dùng được cử chỉ tay trên máy tính này vì kiểm tra camera chưa đạt. Hãy dùng bàn phím.",
    gesturesSwitchedOff: "Nhập bằng cử chỉ đang tắt. Bật lại bằng Alt+G hoặc công tắc Nhập bằng cử chỉ ở đầu màn hình.",
  },
  gestureToggle: {
    label: "Nhập bằng cử chỉ",
    shortcut: "Alt+G",
    dismissNotice: "Đóng thông báo",
  },
  gestureCamera: {
    regionLabel: "Camera nhận cử chỉ tay",
    title: "Camera cử chỉ",
    hide: "Ẩn hình camera",
    show: "Hiện hình camera",
    hideButton: "Ẩn",
    showButton: "Hiện camera",
    gestureLabel: "Cử chỉ",
    confidenceLabel: "Độ tin cậy",
    actionLabel: "Thao tác",
    noHand: "Không thấy tay",
    noGesture: "Không có",
    noAction: "—",
  },
  recording: {
    started: "Đang ghi hình camera cho bài thi này.",
    resumed: "Camera đã hoạt động trở lại. Đang ghi hình camera.",
    unavailable: "Đã dừng ghi hình vì camera không dùng được. Hãy tiếp tục làm bài. Giám thị có thể thấy điều này.",
    denied: "Không bắt đầu ghi hình được vì quyền dùng camera bị chặn. Hãy tiếp tục làm bài. Giám thị có thể thấy điều này.",
  },
  offlineNotice: "Không kết nối được máy chủ thi. Bạn vẫn có thể làm bài. Câu trả lời của bạn được lưu trên máy này và sẽ được gửi khi kết nối lại được máy chủ.",
  outOfFrame: "Hãy quay lại khung hình camera.",
  outOfFrameDetail: "Camera không thấy bạn. Câu trả lời của bạn được giữ và thời gian vẫn chạy.",
  backInFrame: "Bạn đã quay lại khung hình camera.",
  anotherPerson: "Có người khác trong khung hình camera. Trong lúc thi, chỉ mình bạn được ở trong khung hình.",
  anotherPersonDetail: "Hãy nhờ người ở gần bạn tránh khỏi tầm nhìn của camera. Câu trả lời của bạn được giữ và thời gian vẫn chạy.",
  aloneInFrame: "Bây giờ chỉ còn mình bạn trong khung hình camera.",
  backOnline: "Đã có kết nối trở lại. Câu trả lời của bạn đang được gửi.",
  attemptLoadFailed: "Không tải được bài làm hợp lệ. Vẫn chưa sửa được câu trả lời. Hãy khôi phục cùng bài làm này; giờ kết thúc ban đầu vẫn giữ nguyên.",
  retryLoad: "Thử lại",
  attemptLoading: "Đang tải bài làm…",
  checkingSubmission: "Đang kiểm tra bài nộp. Không sửa được câu trả lời nữa.",
  attemptSubmitted: "Đã nộp bài. Không sửa được câu trả lời nữa.",
  attemptCancelled: "Bài làm đã bị huỷ. Không sửa được câu trả lời nữa.",
  unsupportedPaper: (questionTypes: readonly string[]) =>
    `Đề thi chưa được hỗ trợ: ${questionTypes.join(", ")}. Không sửa được câu trả lời. Hãy liên hệ cán bộ khảo thí. Bài làm và giờ kết thúc ban đầu vẫn giữ nguyên.`,
  submissionErrors: {
    pending: "Bài nộp đang chờ xử lý. Hãy khôi phục cùng yêu cầu nộp bài và biên nhận.",
    "storage-unrecoverable": "Không khôi phục được bộ nhớ lưu bài nộp. Bài làm đã lưu vẫn được giữ. Hãy thử khôi phục bộ nhớ lại.",
    "accepted-receipt-not-saved": "Máy chủ đã nhận bài nộp, nhưng không lưu được biên nhận trên máy. Hãy thử khôi phục biên nhận lại.",
    "finalized-receipt-not-saved": "Bài làm đã được chốt, nhưng không lưu được biên nhận trên máy. Hãy thử khôi phục biên nhận lại.",
    "recovery-not-recorded": "Không ghi nhận được việc khôi phục biên nhận. Vẫn không sửa được câu trả lời. Hãy thử lưu lại.",
    "answers-need-recovery": "Cần khôi phục câu trả lời trước khi nộp bài. Các lựa chọn đang chờ vẫn được giữ.",
    "submission-not-recorded": "Không ghi nhận được bài nộp trên máy này. Chưa có bài nộp nào được gửi. Hãy thử lưu lại.",
    "sign-in-required": "Hãy đăng nhập lại để khôi phục bài nộp. Bài làm đã lưu vẫn được giữ.",
    unconfirmed: "Bài nộp chưa được xác nhận. Vẫn không sửa được câu trả lời. Hãy khôi phục cùng yêu cầu nộp bài và biên nhận.",
  },
  problems: {
    submit: "Nộp bài làm",
    storage: {
      title: "Không lưu được câu trả lời",
      message: "Bộ nhớ lưu câu trả lời trên máy bị lỗi. Các câu trả lời đã có vẫn được giữ. Hãy thử lưu lại trước khi làm tiếp.",
      action: "Thử lưu lại",
    },
    finalized: {
      title: "Bài làm này đã đóng",
      message: "Máy chủ đã chốt bài làm này. Không sửa được câu trả lời nữa. Các câu trả lời đang chờ vẫn được giữ; cần khôi phục biên nhận.",
    },
    conflict: {
      title: "Câu trả lời của bạn đã thay đổi trên máy chủ",
      message: "Máy chủ có phiên bản câu trả lời mới hơn. Lựa chọn trên máy của bạn vẫn được giữ. Hãy xác nhận trước khi lưu đè lên câu trả lời đã khôi phục từ máy chủ, hoặc liên hệ cán bộ khảo thí.",
      action: "Lưu lựa chọn tôi đã giữ",
    },
    recovery: {
      title: "Cần khôi phục câu trả lời",
      message: "Cần khôi phục câu trả lời. Các câu trả lời đang chờ vẫn được giữ. Hãy khôi phục câu trả lời để kiểm tra với máy chủ trước khi thử lại, hoặc liên hệ cán bộ khảo thí.",
      action: "Khôi phục câu trả lời",
    },
    attemptMissing: {
      title: "Không tìm thấy bài làm",
      message: "Máy chủ thi không có thông tin về bài làm này. Câu trả lời của bạn được giữ trên máy này. Hãy liên hệ cán bộ khảo thí.",
      action: "Kiểm tra lại",
    },
    submission: {
      title: "Có vấn đề khi nộp bài",
      message: "Chưa xác nhận được bài nộp của bạn. Câu trả lời của bạn vẫn được giữ.",
      action: "Khôi phục bài nộp",
    },
    timeUp: { title: "Đã hết giờ", message: "Đã quá giờ kết thúc bài thi. Không sửa được câu trả lời nữa. Các câu trả lời đang chờ vẫn được giữ." },
    submitting: { title: "Đang nộp bài thi", message: "Đang kiểm tra bài nộp. Không sửa được câu trả lời nữa." },
  },
  saveStatus: {
    checking: "Đang kiểm tra câu trả lời đã lưu…",
    loading: "Đang tải câu trả lời đã lưu…",
    offline: "Mất kết nối. Câu trả lời được giữ trên máy này.",
    saving: "Đang lưu câu trả lời…",
    saved: "Đã lưu câu trả lời",
  },
  compileFailed: "Chương trình không biên dịch được.",
  attemptLabel: "Bài làm",
  deadlineLabel: "Giờ kết thúc",
  submitDialog: {
    title: "Nộp bài làm này?",
    description: (answered: number, total: number) =>
      `Bạn đã trả lời ${answered} trên ${total} câu. Nhấn Ctrl+Shift+Enter lần nữa để nộp bài, hoặc Escape để làm tiếp.`,
    continue: "Làm tiếp bài thi",
    confirm: "Xác nhận nộp bài",
  },
  receipt: {
    label: "Biên nhận nộp bài",
    title: "Đã nộp bài thi",
    confirmed: "Đã xác nhận bài nộp. Không sửa được câu trả lời nữa.",
    detailsLabel: "Thông tin bài nộp",
    outcomesHeading: "Các câu trả lời đang được lưu khi bạn nộp bài",
    storageFailed: "Bộ nhớ lưu câu trả lời trên máy bị lỗi. Hãy thử lưu lại để giữ các lựa chọn chưa được áp dụng.",
    retryStorage: "Thử lưu lại",
    pendingRetained: "Các lựa chọn đang chờ trên máy được giữ riêng và chưa được xác nhận là đã nhận.",
    student: "Sinh viên",
    studentCode: "Mã sinh viên",
    exam: "Bài thi",
    subject: "Môn học",
    room: "Phòng",
    seat: "Chỗ ngồi",
    submittedAt: "Nộp lúc",
    outcome: (position: number | undefined, outcome: SubmissionOutcome) =>
      `Câu ${position ?? ""}: ${outcome === "NotApplied"
        ? "Chưa được áp dụng. Câu trả lời trên máy của bạn vẫn được giữ. Hãy liên hệ cán bộ khảo thí."
        : outcome === "AlreadyAccepted" ? "Máy chủ đã nhận từ trước." : "Máy chủ đã nhận."}`,
  },
  verification: {
    label: "Bài nộp được bảo vệ",
    verified: "Đã xác minh biên nhận nộp bài. Đã gỡ các hạn chế của bài thi.",
    checking: "Đang xác minh biên nhận nộp bài…",
    failed: "Không xác minh được biên nhận nộp bài cho phiên khoá máy này. Bạn có thể thử xác minh lại hoặc dùng khôi phục khẩn cấp.",
    retry: "Thử xác minh lại",
  },
};

// ── Accessibility panel and Read aloud ─────────────────────────────────────────────────────────────────────────────
// Web terms: "Trợ năng", "Cài đặt trợ năng", "Đọc to", "Cỡ chữ", "Tốc độ đọc". Role words as NVDA says them in Vietnamese.

const accessibilityPanel: Vi<"accessibilityPanel"> = {
  open: "Trợ năng",
  title: "Cài đặt trợ năng",
  description: "Thay đổi được áp dụng ngay và lưu trên máy tính này.",
  textSize: "Cỡ chữ",
  scale: (n: number) => (n === 100 ? "100% (mặc định)" : `${n}%`),
  readAloud: "Đọc to",
  readAloudHint:
    "Đọc các thông báo trên màn hình bằng giọng máy tính. Hãy tắt mục này nếu bạn dùng NVDA hoặc Narrator, nếu không bạn sẽ nghe mọi thứ hai lần. Alt+R bật hoặc tắt chức năng này ở mọi màn hình.",
  theme: "Màu giao diện",
  zoom: "Thu phóng",
  zoomLevel: (n: number) => (n === 100 ? "100% (mặc định)" : `${n}%`),
  speechRate: "Tốc độ đọc",
  speechRateValue: (rate: number) => (rate === 1 ? "Tốc độ thường (mặc định)" : `Gấp ${rate.toLocaleString("vi-VN")} lần tốc độ thường`),
  actionSounds: "Âm báo thao tác",
  actionSoundsHint:
    "Phát một tiếng ngắn khi bạn chọn đáp án, chuyển câu, lưu bài, hoặc khi có việc cần bạn chú ý. Các thông báo đọc to vẫn giữ nguyên.",
  actionSoundVolume: "Âm lượng âm báo",
  actionSoundVolumeValue: (percent: number) => `${percent}%`,
  actionSoundStyle: "Kiểu âm báo",
  actionSoundStyles: {
    soft: "Nhẹ",
    bright: "Trong",
    square: "Cổ điển",
  },
};

const readAloud: Vi<"readAloud"> = {
  roles: {
    button: "Nút",
    link: "Liên kết",
    tab: "Thẻ",
    checkbox: "Hộp kiểm",
    editText: "Ô nhập văn bản",
    password: "Ô mật khẩu",
    comboBox: "Hộp chọn",
    switch: "Công tắc",
    slider: "Thanh trượt",
  },
  heading: (level: string) => `Tiêu đề mức ${level}`,
  pressed: "Đang bật",
  notPressed: "Đang tắt",
  required: "Bắt buộc",
  invalid: "Nội dung không hợp lệ",
  unavailable: "Không dùng được",
  shortcut: (keys: string) => `Phím tắt ${keys}`,
  selected: "Đã chọn",
  notSelected: "Chưa chọn",
  checked: "Đã đánh dấu",
  notChecked: "Chưa đánh dấu",
  partlyChecked: "Đánh dấu một phần",
  on: "Bật",
  off: "Tắt",
  expanded: "Đang mở rộng",
  collapsed: "Đang thu gọn",
  currentStep: "Bước hiện tại",
  blank: "Trống",
  characters: (count: number) => `${count} ký tự`,
  words: (count: number) => `${count} từ`,
  space: "Khoảng trắng",
};

const readAloudControl: Vi<"readAloudControl"> = {
  keys: "Alt+R",
  pauseKeys: "Alt+P",
  turnedOn: "Đã bật đọc to. Nhấn Alt R để tắt.",
  turnedOff: "Đã tắt đọc to.",
  startHint: "Để nghe ứng dụng này đọc to, hãy nhấn Alt R.",
  hint: "Nhấn Alt+R để bật hoặc tắt Đọc to.",
  twoVoices: {
    label: "Đọc to và trình đọc màn hình của bạn",
    message: "Có trình đọc màn hình đang chạy và Đọc to đang bật, nên bạn có thể nghe mọi thứ hai lần.",
    turnOff: "Tắt Đọc to",
    keep: "Giữ Đọc to",
  },
};

const language: Vi<"language"> = {
  locked: "Không đổi được ngôn ngữ trong lúc làm bài. Bạn có thể đổi sau khi ca thi kết thúc.",
  hint: "Nhấn Alt+L để chuyển giữa English và Tiếng Việt.",
};

export const desktopVi: Catalog<DesktopStrings> = {
  testDay,
  deviceCheck,
  examPlayer,
  accessibilityPanel,
  boot,
  preflight,
  examEntry,
  suspension,
  signInAgain,
  serviceConnectivity,
  blockedResource,
  demoRecovery,
  readAloud,
  readAloudControl,
  deviceProtection,
  language,
};
