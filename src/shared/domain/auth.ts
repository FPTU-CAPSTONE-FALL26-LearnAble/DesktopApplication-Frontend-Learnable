export interface User {
  id: string;
  /** The student's code (e.g. SE1234), shown to people. Missing while the exam service does not send it. */
  userCode?: string;
  fullName: string;
  email: string;
  role: "student";
}
