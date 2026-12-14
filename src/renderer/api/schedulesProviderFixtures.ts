interface ScheduleWireCase {
  path: string;
  status: number;
  authorization: string | null;
  response: string;
}
interface ScheduleProvider {
  day: string;
  empty: ScheduleWireCase;
  pages: ScheduleWireCase[];
  updatedPages: ScheduleWireCase[];
  failures: ScheduleWireCase[];
  scheduleIds: string[];
  enrollmentIds: string[];
}
declare const __SCHEDULE_PROVIDER_CASES__: ScheduleProvider;
export const schedulesProvider = __SCHEDULE_PROVIDER_CASES__;
export const scheduleResponse = (wire: ScheduleWireCase) => new Response(wire.response, { status: wire.status });
