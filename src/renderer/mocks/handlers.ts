import { HttpResponse, delay, http } from "msw";
import { demoQuestions } from "./examQuestions";
import { demoSessionId } from "./examSession";
import { testDayHandlers } from "@/mocks/testDay";
import { mockSubmit } from "./examSubmission";

/**
 * MSW cho các endpoint desktop (API-01, 04–08, 20) — hợp đồng bám SRS §9.
 * Fixture: ten English introductory-computing questions for the student demo.
 */

const BASE = "/api/v1";

const DURATION_MINUTES = 60;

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
      sessionId: demoSessionId(),
      examName: "Thi cuối kỳ PRO192 — Đợt 1",
      durationMinutes: DURATION_MINUTES,
      endsAt: new Date(Date.now() + DURATION_MINUTES * 60_000).toISOString(),
    });
  }),

  // API-05 — câu hỏi của phiên (không kèm đáp án đúng)
  http.get(`${BASE}/exam-sessions/:sessionId/questions`, async () => {
    await delay(500);
    return HttpResponse.json({ questions: demoQuestions });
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
