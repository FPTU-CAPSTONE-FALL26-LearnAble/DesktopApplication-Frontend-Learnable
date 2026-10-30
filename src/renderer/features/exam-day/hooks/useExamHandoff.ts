import { useTestDayState } from "../store/testDayStore";
export function useExamHandoff() {
  const session = useTestDayState((state) => state.context.session);
  const deviceResult = useTestDayState((state) => state.context.deviceResult);
  return { session, deviceResult };
}
