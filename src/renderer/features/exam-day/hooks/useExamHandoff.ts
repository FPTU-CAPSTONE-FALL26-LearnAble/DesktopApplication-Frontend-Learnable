import { useTestDayState } from "../store/testDayStore";
export function useExamHandoff() {
  const attempt = useTestDayState((state) => state.context.attempt);
  const deviceResult = useTestDayState((state) => state.context.deviceResult);
  const enrollment = useTestDayState((state) => state.context.enrollment);
  const step = useTestDayState((state) => state.step);
  return { attempt, deviceResult, enrollment, step };
}
