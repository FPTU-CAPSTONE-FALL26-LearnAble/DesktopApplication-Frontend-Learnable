import { useMutation } from "@tanstack/react-query";
import { login } from "@/api/auth";
import { startExamSession } from "@/api/exam";
import { tokenStore } from "@/lib/auth/tokenStore";
import { useAuthStore } from "@/features/auth/store/authStore";

/**
 * FR-01 trên desktop: đăng nhập xong là vào thẳng phiên thi được xếp lịch
 * (API-01 → API-04). App thi không có màn hình nào khác để đi.
 */
export function useLoginAndStartExam() {
  const setUser = useAuthStore((s) => s.setUser);
  return useMutation({
    mutationFn: async (body: { email: string; password: string }) => {
      const { token, user } = await login(body);
      tokenStore.set(token);
      setUser(user);
      return startExamSession();
    },
  });
}
