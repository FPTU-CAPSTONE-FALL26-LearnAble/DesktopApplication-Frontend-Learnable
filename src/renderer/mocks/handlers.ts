import { HttpResponse, delay, http } from "msw";
import type { ExamQuestion } from "@shared/domain/exam";
import { testDayHandlers } from "@/mocks/testDay";
import { mockSubmit } from "./examSubmission";

/**
 * MSW cho các endpoint desktop (API-01, 04–08, 20) — hợp đồng bám SRS §9.
 * Fixture: đề 60 câu (ca khó §10), tiếng Việt đủ dấu, một câu tiếng Anh (lang).
 */

const BASE = "/api/v1";

const SESSION_ID = "phien-thi-demo";
const DURATION_MINUTES = 60;

const questions: ExamQuestion[] = Array.from({ length: 60 }, (_, i) => {
  if (i === 1) {
    return {
      id: `q${i + 1}`,
      stem: "Which collection type in Java preserves insertion order and allows duplicates?",
      stemLang: "en",
      options: [
        { id: "a", letter: "A", text: "HashSet" },
        { id: "b", letter: "B", text: "ArrayList" },
        { id: "c", letter: "C", text: "TreeMap" },
        { id: "d", letter: "D", text: "PriorityQueue" },
      ],
    };
  }
  return {
    id: `q${i + 1}`,
    stem: `Câu ${i + 1}: Khi một lớp triển khai nhiều interface có phương thức trùng chữ ký, trình biên dịch xử lý thế nào để giữ được tính nhất quán?`,
    stemLang: "vi",
    options: [
      { id: "a", letter: "A", text: "Lớp chỉ cần một triển khai duy nhất cho chữ ký đó" },
      { id: "b", letter: "B", text: "Trình biên dịch báo lỗi xung đột ngay lập tức" },
      { id: "c", letter: "C", text: "Phương thức của interface khai báo sau được ưu tiên" },
      { id: "d", letter: "D", text: "Phải đổi tên một trong hai phương thức" },
    ],
  };
});

export const handlers = [
  // API-01 — đăng nhập
  http.post(`${BASE}/auth/login`, async ({ request }) => {
    await delay(400);
    const body = (await request.json()) as { email?: string; password?: string };
    if (body.password === "sai-mat-khau") {
      return HttpResponse.json({ message: "Invalid credentials" }, { status: 401 });
    }
    return HttpResponse.json({
      token: "mock-jwt-token",
      user: {
        id: "sv-001",
        fullName: "Nguyễn Hữu Phước",
        email: body.email ?? "sv@fpt.edu.vn",
        role: "student",
      },
    });
  }),

  // API-04 — bắt đầu phiên thi được xếp lịch cho sinh viên này
  http.post(`${BASE}/exam-sessions/start`, async () => {
    await delay(400);
    return HttpResponse.json({
      sessionId: SESSION_ID,
      examName: "Thi cuối kỳ PRO192 — Đợt 1",
      durationMinutes: DURATION_MINUTES,
      endsAt: new Date(Date.now() + DURATION_MINUTES * 60_000).toISOString(),
    });
  }),

  // API-05 — câu hỏi của phiên (không kèm đáp án đúng)
  http.get(`${BASE}/exam-sessions/:sessionId/questions`, async () => {
    await delay(500);
    return HttpResponse.json({ questions });
  }),

  // API-06 — auto-save đáp án
  http.put(`${BASE}/exam-sessions/:sessionId/answers`, async () => {
    await delay(250);
    return HttpResponse.json({ saved: true });
  }),

  // API-07 — nộp bài
  http.post(`${BASE}/exam-sessions/:sessionId/submit`, async ({ params }) => {
    await delay(600);
    return HttpResponse.json(mockSubmit(String(params.sessionId)));
  }),

  // API-08 — log cử chỉ (§11 mục 1: log, không phải nhận diện)
  http.post(`${BASE}/gesture/events`, async () => {
    await delay(100);
    return HttpResponse.json({ logged: true });
  }),

  // API-20 — sự kiện giám sát
  http.post(`${BASE}/proctoring/events`, async () => {
    await delay(100);
    return HttpResponse.json({ logged: true });
  }),

  // Ngày thi (TD-02 → TD-05) — kịch bản đổi bằng ?scenario=
  ...testDayHandlers,
];
