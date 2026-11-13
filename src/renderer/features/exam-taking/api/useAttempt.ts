import { useQuery } from "@tanstack/react-query";
import { getExamSession, getSessionQuestions } from "@/api/exam";
import type { PlayerAttempt } from "@shared/domain/exam";

/**
 * Thông tin bài làm (tên, endsAt). Đã có từ TD-05 → dùng luôn, không gọi mạng;
 * chỉ có id (vào lại sau crash, UC-18) → the development fixture's exam-session read.
 */
export function useAttemptInfo(attemptId: string | undefined, known?: PlayerAttempt) {
  return useQuery({
    queryKey: ["attempt", attemptId, "info"],
    queryFn: () => getExamSession(attemptId!),
    enabled: Boolean(attemptId) && !known,
    staleTime: Infinity,
    retry: 3,
  });
}

export function useAttemptQuestions(attemptId: string) {
  return useQuery({
    queryKey: ["attempt", attemptId, "questions"],
    queryFn: () => getSessionQuestions(attemptId),
    // Câu hỏi của bài làm bất biến — không refetch giữa chừng buổi thi.
    staleTime: Infinity,
    retry: 3,
  });
}
