import { useMutation, useQuery } from "@tanstack/react-query";
import { getSessionQuestions, submitExam } from "@/api/exam";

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
