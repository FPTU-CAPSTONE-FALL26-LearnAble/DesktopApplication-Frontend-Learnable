/** Screens Tier 1 can reach without a backend. Exam-day steps after sign-in need the mock backend (see e2e/README.md). */
export interface Screen {
  id: string;
  route: string;
  /** Plan reference (Desktop Screen Reader Audit Plan §1). */
  ref: string;
  /** Limit axe to this selector, to leave demo-only controls out of the findings. */
  axeScope?: string;
}

export const SCREENS: Screen[] = [
  { id: "welcome", route: "/", ref: "R1" },
  { id: "sign-in", route: "/dang-nhap", ref: "R2" },
  { id: "assessment-player", route: "/desktop-demos/assessment-player", ref: "R10" },
  { id: "coding-workspace", route: "/desktop-demos/coding-workspace", ref: "R11" },
  { id: "plantuml-workspace", route: "/desktop-demos/plantuml-workspace", ref: "R12" },
  // The demo's state toolbar (lockdown select, checkboxes, Replay) sits above <main>; it never ships.
  { id: "submission-receipt", route: "/desktop-demos/submission-receipt", ref: "R13", axeScope: "main" },
  { id: "device-check", route: "/desktop-demos/device-check", ref: "R15" },
  { id: "test-day-shell", route: "/desktop-demos/test-day-shell", ref: "R16" },
];
