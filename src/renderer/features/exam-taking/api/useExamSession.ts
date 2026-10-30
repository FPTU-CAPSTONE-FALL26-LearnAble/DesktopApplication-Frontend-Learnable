import { useMutation, useQuery } from "@tanstack/react-query";
import { getExamSession, getSessionQuestions, submitExam } from "@/api/exam";
import type { ExamSession } from "@shared/domain/exam";

/**
 * Thông tin phiên (tên, endsAt). Đã có từ TD-05 → dùng luôn, không gọi mạng;
 * chỉ có id (vào lại sau crash, UC-18) → GET /exam-sessions/:id.
 */
export function useExamSessionInfo(sessionId: string | undefined, known?: ExamSession) {
  return useQuery({
    queryKey: ["exam-session", sessionId, "info"],
    queryFn: () => getExamSession(sessionId!),
    enabled: Boolean(sessionId) && !known,
    staleTime: Infinity,
    retry: 3,
  });
}

export function useSessionQuestions(sessionId: string) {
  return useQuery({
    queryKey: ["exam-session", sessionId, "questions"],
    queryFn: () => getSessionQuestions(sessionId),
    // Câu hỏi phiên thi bất biến — không refetch giữa chừng buổi thi.
    staleTime: Infinity,
    retry: 3,
  });
}

export function useSubmitExam(sessionId: string) {
  return useMutation({ mutationFn: () => submitExam(sessionId) });
}
