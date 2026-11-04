/** Version the mock session whenever question meaning changes, retaining old work. */
export function demoSessionId(enrollmentId = "enr-1"): string {
  const primary = "phien-thi-demo-en-v1";
  return enrollmentId === "enr-1" ? primary : `${primary}-${enrollmentId}`;
}
