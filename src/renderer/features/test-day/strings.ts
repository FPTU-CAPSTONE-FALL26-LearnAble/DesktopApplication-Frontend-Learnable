/**
 * Test-day flow (TD-01 → TD-05) — copy riêng của desktop, tiếng Anh theo
 * SRS §5.2 ("All documents, screens and messages are in English").
 * Nguồn: Test-Day Screen-Flow Spec v2 (style B).
 */
export const testDay = {
  steps: {
    signIn: "Sign in",
    confirmExam: "Confirm exam",
    checkIn: "Check-in",
    devices: "Check devices",
    start: "Start",
  },
  stepsLabel: "Exam steps",
  stepDone: "done",

  identity: {
    connected: "Connected",
    candidate: (name: string, id: string) => `${name} · ${id}`,
  },

  footer: {
    repeat: "Repeat",
    repeatKeys: "Ctrl + 5",
    primaryKeys: "Ctrl + Enter",
  },
} as const;
