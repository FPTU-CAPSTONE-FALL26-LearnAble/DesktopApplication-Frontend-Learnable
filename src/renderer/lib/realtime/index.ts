import { getEnrollmentStatus } from "@/api/testDay";
import { createBrowserSocketConnector } from "./browserSocket";
import { createEnrollmentEvents } from "./enrollmentEvents";

export * from "./enrollmentEvents";

/** Port dùng thật trong app: WebSocket + polling GET /exam-enrollments/:id. */
export const enrollmentEvents = createEnrollmentEvents({
  socket: createBrowserSocketConnector(),
  fetchStatus: (enrollmentId) => getEnrollmentStatus(enrollmentId),
});
