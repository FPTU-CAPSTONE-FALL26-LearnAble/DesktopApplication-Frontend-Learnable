export interface ExamSession {
  sessionId: string;
  examName: string;
  durationMinutes: number;
  endsAt: string;
}
export interface ExamOption {
  id: string;
  letter: string;
  text: string;
}
export interface ExamQuestion {
  id: string;
  stem: string;
  stemLang?: string;
  options: ExamOption[];
}
