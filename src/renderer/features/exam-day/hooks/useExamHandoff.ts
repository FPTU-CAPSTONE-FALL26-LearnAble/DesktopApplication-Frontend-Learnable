import { useTestDayState } from "../store/testDayStore";
export function useExamHandoff() {
  const session = useTestDayState((state) => state.context.session);
  const deviceResult = useTestDayState((state) => state.context.deviceResult);
  const enrollment = useTestDayState((state) => state.context.enrollment);
  const step = useTestDayState((state) => state.step);
  return { session, deviceResult, enrollment, step };
}
