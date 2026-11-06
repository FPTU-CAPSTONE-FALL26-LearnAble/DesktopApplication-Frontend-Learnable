import { HttpResponse, delay, http, ws } from "msw";
import { mockSubmissionStatus } from "./examSubmission";
import { demoSessionId } from "./examSession";
import type { Enrollment, EnrollmentStatus, EnrollmentStatusValue } from "@shared/domain/enrollment";

/**
 * MSW cho luồng ngày thi (plan §3). Một "kịch bản" quyết định dữ liệu và dòng
 * thời gian; đổi bằng `?scenario=` trên URL (trước dấu #) hoặc
 * localStorage["learnable.mock.scenario"], rồi tải lại trang.
 *
 *   one            1 ca: điểm danh sau 8 s; lecturer opening is explicit
 *   several        2 ca cùng lúc + 1 ca chiều (chưa chọn được)
 *   none           không có ca nào bây giờ, có ca kế tiếp
 *   late           đến muộn: đề đã mở, còn ít thời gian hơn thời lượng bài
 *   checkedIn      đã được điểm danh trước khi đăng nhập (bỏ qua TD-03)
 *   inProgress     đang làm dở (crash) → vào lại phiên (UC-18)
 *   startFails     automatic admission returns server 500 after lecturer opening
 *
 * "Không có camera" là chuyện thiết bị, không phải API — giả lập ở port camera.
 */

export const MOCK_SCENARIOS = [
  "one",
  "several",
  "none",
  "late",
  "checkedIn",
  "inProgress",
  "startFails",
] as const;
export type MockScenario = (typeof MOCK_SCENARIOS)[number];

const STORAGE_KEY = "learnable.mock.scenario";
const BASE = "/api/v1";
const MINUTE = 60_000;

export function readMockScenario(): MockScenario {
  const fromUrl = new URLSearchParams(location.search).get("scenario");
  const fromStorage = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  const value = fromUrl ?? fromStorage;
  return MOCK_SCENARIOS.includes(value as MockScenario) ? (value as MockScenario) : "one";
}

interface MockEnrollment {
  data: Omit<Enrollment, "status">;
  /** Mốc điểm danh; null = chưa bao giờ (mặc định cho ca không phải của bây giờ). */
  checkInAt: number | null;
  devicesChecked: boolean;
  examOpen: boolean;
  startedSessionId: string | null;
  /** ms epoch — hết giờ của phiên đã bắt đầu (min(start + thời lượng, hết ca)). */
  sessionEndsAt: number | null;
}

interface MockState {
  scenario: MockScenario;
  enrollments: MockEnrollment[];
}

let state: MockState | null = null;
const openingListeners = new Map<string, Set<() => void>>();

/** Dựng lại dữ liệu kịch bản; test gọi để bắt đầu sạch với mốc thời gian mới. */
export function resetTestDayMock(scenario: MockScenario = readMockScenario(), now = Date.now()) {
  state = { scenario, enrollments: buildEnrollments(scenario, now) };
  return state;
}

function current(): MockState {
  return state ?? resetTestDayMock();
}

function makeEnrollment(
  id: string,
  over: Partial<Omit<Enrollment, "status" | "shiftStart" | "shiftEnd" | "checkInOpensAt">> & {
    /** ms epoch */
    shiftStart: number;
    durationMinutes: number;
  },
  checkInAt: number | null,
  examOpen = false,
): MockEnrollment {
  const shiftStart = over.shiftStart;
  const shiftEnd = shiftStart + over.durationMinutes * MINUTE;
  return {
    data: {
      enrollmentId: id,
      examName: over.examName ?? "Final exam",
      subjectCode: over.subjectCode ?? "PRO192",
      subjectName: over.subjectName ?? "Object-Oriented Programming",
      shiftStart: new Date(shiftStart).toISOString(),
      shiftEnd: new Date(shiftEnd).toISOString(),
      checkInOpensAt: new Date(shiftStart - 30 * MINUTE).toISOString(),
      room: over.room ?? "BE-301",
      seat: over.seat ?? "14",
      durationMinutes: over.durationMinutes,
    },
    checkInAt,
    devicesChecked: false,
    examOpen,
    startedSessionId: null,
    sessionEndsAt: null,
  };
}

function buildEnrollments(scenario: MockScenario, now: number): MockEnrollment[] {
  const onTime = () => makeEnrollment("enr-1", { shiftStart: now + 40_000, durationMinutes: 90 }, now + 8_000);
  switch (scenario) {
    case "one":
    case "startFails":
      return [onTime()];
    case "several":
      return [
        onTime(),
        makeEnrollment(
          "enr-2",
          { subjectCode: "SWR302", subjectName: "Software Requirements", shiftStart: now + 40_000, durationMinutes: 60, room: "BE-302", seat: "3" },
          now + 8_000,
        ),
        makeEnrollment(
          "enr-3",
          { subjectCode: "MAD101", subjectName: "Discrete Mathematics", shiftStart: now + 5 * 60 * MINUTE, durationMinutes: 60 },
          null,
        ),
      ];
    case "none":
      return [
        makeEnrollment(
          "enr-9",
          { subjectCode: "MAD101", subjectName: "Discrete Mathematics", shiftStart: now + 3 * 60 * MINUTE, durationMinutes: 60 },
          null,
        ),
      ];
    case "late":
      // Ca 90 phút đã mở được 75 phút → còn 15 phút.
      return [makeEnrollment("enr-1", { shiftStart: now - 75 * MINUTE, durationMinutes: 90 }, now + 3_000, true)];
    case "checkedIn":
      return [makeEnrollment("enr-1", { shiftStart: now + 40_000, durationMinutes: 90 }, now - MINUTE)];
    case "inProgress": {
      const e = makeEnrollment("enr-1", { shiftStart: now - 20 * MINUTE, durationMinutes: 90 }, now - 30 * MINUTE, true);
      e.devicesChecked = true;
      e.startedSessionId = demoSessionId(e.data.enrollmentId);
      e.sessionEndsAt = Date.parse(e.data.shiftEnd);
      return [e];
    }
  }
}

function statusOf(e: MockEnrollment, now: number): EnrollmentStatusValue {
  if (e.startedSessionId) return "inProgress";
  if (e.checkInAt === null || now < e.checkInAt) return "notCheckedIn";
  return e.devicesChecked ? "devicesChecked" : "checkedIn";
}

function snapshot(e: MockEnrollment, now: number): EnrollmentStatus {
  return {
    status: statusOf(e, now),
    examOpen: e.examOpen,
    shiftEnded: now >= Date.parse(e.data.shiftEnd),
    serverTime: new Date(now).toISOString(),
    ...(e.startedSessionId ? { sessionId: e.startedSessionId } : {}),
  };
}

function sessionOf(e: MockEnrollment, now: number) {
  const endsAt = e.sessionEndsAt ?? Date.parse(e.data.shiftEnd);
  return {
    sessionId: e.startedSessionId,
    examName: `${e.data.subjectCode} — ${e.data.examName}`,
    durationMinutes: Math.max(0, Math.round((endsAt - now) / MINUTE)),
    endsAt: new Date(endsAt).toISOString(),
    serverTime: new Date(now).toISOString(),
    submission: e.startedSessionId ? mockSubmissionStatus(e.startedSessionId) : { status: "in_progress" as const },
  };
}

function find(id: unknown): MockEnrollment | undefined {
  return current().enrollments.find((e) => e.data.enrollmentId === id);
}

/** Ca "bây giờ" = trong cửa sổ điểm danh và chưa hết ca. */
function isAvailableNow(e: MockEnrollment, now: number): boolean {
  return now >= Date.parse(e.data.checkInOpensAt) && now < Date.parse(e.data.shiftEnd);
}

/** Development fixture only; production never imports this mock module. */
export function openMockExam(enrollmentId: string): boolean {
  const e = find(enrollmentId);
  if (!e || !isAvailableNow(e, Date.now()) || e.examOpen) return false;
  e.examOpen = true;
  openingListeners.get(enrollmentId)?.forEach((notify) => notify());
  return true;
}

export function openAvailableMockExams(): void {
  current().enrollments.forEach((e) => openMockExam(e.data.enrollmentId));
}

const enrollmentSocket = ws.link(/\/ws\/enrollments\/[^/?]+/);

export const testDayHandlers = [
  http.get(`${BASE}/me/exam-schedules`, async ({ request }) => {
    await delay(300);
    const query = new URL(request.url).searchParams;
    const pageNumber = Number(query.get("page") ?? 1);
    const pageSize = Number(query.get("pageSize") ?? 20);
    const from = Date.parse(query.get("from") ?? "");
    const to = Date.parse(query.get("to") ?? "");
    const all = current().enrollments.filter(e => Date.parse(e.data.shiftEnd) > from && Date.parse(e.data.shiftStart) < to);
    const totalPages = Math.ceil(all.length / pageSize);
    return HttpResponse.json({
      success: true, message: "Success", errors: null,
      data: {
        items: all.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map((e, index) => ({
          schedule: { examScheduleId: `00000000-0000-4000-8000-${String((pageNumber - 1) * pageSize + index + 1).padStart(12, "0")}`, examName: e.data.examName, roomName: e.data.room,
            startsAt: e.data.shiftStart, endsAt: e.data.shiftEnd, entryOpensAt: e.data.checkInOpensAt, entryClosesAt: e.data.shiftEnd, status: "Published" },
          seatCode: e.data.seat, invigilatorRole: null,
        })),
        pageNumber, pageSize, totalCount: all.length, totalPages, hasPreviousPage: pageNumber > 1, hasNextPage: pageNumber < totalPages,
      },
    });
  }),

  http.get(`${BASE}/exam-enrollments/:id`, async ({ params }) => {
    await delay(150);
    const e = find(params.id);
    if (!e) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return HttpResponse.json(snapshot(e, Date.now()));
  }),

  http.post(`${BASE}/exam-enrollments/:id/device-check`, async ({ params, request }) => {
    await delay(250);
    const e = find(params.id);
    if (!e) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    const body = (await request.json()) as { cameraOk?: boolean };
    e.devicesChecked = true;
    return HttpResponse.json({ flagged: body.cameraOk === false });
  }),

  http.post(`${BASE}/exam-enrollments/:id/start`, async ({ params }) => {
    await delay(400);
    const e = find(params.id);
    if (!e) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    const now = Date.now();
    const snap = snapshot(e, now);
    if (current().scenario === "startFails") {
      return HttpResponse.json({ message: "Server error" }, { status: 500 });
    }
    if (!snap.examOpen || snap.shiftEnded || !isAvailableNow(e, now)) {
      return HttpResponse.json({ message: "Exam is not open" }, { status: 409 });
    }
    // BR-11 (mới): phải được điểm danh và đã kiểm thiết bị; phiên dở thì trả lại.
    if (!e.startedSessionId && snap.status !== "devicesChecked") {
      return HttpResponse.json({ message: "Not ready to start" }, { status: 409 });
    }
    e.startedSessionId ??= demoSessionId(e.data.enrollmentId);
    e.sessionEndsAt ??= Math.min(now + e.data.durationMinutes * MINUTE, Date.parse(e.data.shiftEnd));
    return HttpResponse.json(sessionOf(e, now));
  }),

  // Vào lại phiên đang dở (UC-18): cùng hình dạng với /start.
  http.get(`${BASE}/exam-sessions/:sessionId`, async ({ params }) => {
    await delay(200);
    const e = current().enrollments.find((x) => x.startedSessionId === params.sessionId);
    if (!e) return HttpResponse.json({ message: "Not found" }, { status: 404 });
    return HttpResponse.json(sessionOf(e, Date.now()));
  }),

  // Opening is a fixture action; check-in and shift expiry retain their timers.
  enrollmentSocket.addEventListener("connection", ({ client }) => {
    const id = decodeURIComponent(client.url.pathname.split("/").pop() ?? "");
    const e = find(id);
    if (!e) {
      client.close(4404, "Unknown enrollment");
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (time: number | null, type: string) => {
      if (time === null) return;
      const wait = time - Date.now();
      if (wait <= 0) return; // đã qua: client bắt kịp bằng GET khi mở socket
      timers.push(setTimeout(() => client.send(JSON.stringify({ type })), wait));
    };
    at(e.checkInAt, "CHECKED_IN");
    const notifyOpening = () => client.send(JSON.stringify({ type: "EXAM_OPENED" }));
    const listeners = openingListeners.get(id) ?? new Set<() => void>();
    listeners.add(notifyOpening); openingListeners.set(id, listeners);
    at(Date.parse(e.data.shiftEnd), "SHIFT_ENDED");
    client.addEventListener("close", () => {
      timers.forEach(clearTimeout); listeners.delete(notifyOpening);
      if (!listeners.size) openingListeners.delete(id);
    });
  }),
];
