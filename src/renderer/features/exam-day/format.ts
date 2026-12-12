/**
 * Ngày giờ theo SRS §5.2: dd/MM/yyyy, 24 giờ, giờ Việt Nam (UTC+7) — bất kể máy
 * phòng thi đặt múi giờ nào.
 */
const TIME_ZONE = "Asia/Ho_Chi_Minh";

// Numeric only, so the output is the same in both interface languages: kept "en-GB" on purpose rather than
// localDateFormat(), which in Vietnamese would put the time before the date.

const timeFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const formatTime = (iso: string | number): string => timeFormat.format(new Date(iso));
export const formatDate = (iso: string | number): string => dateFormat.format(new Date(iso));

/** mm:ss (hoặc h:mm:ss khi ≥ 1 giờ) cho đồng hồ đếm ngược. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Schedule discovery fills fields the exam service does not send with this placeholder. */
const UNKNOWN = "Unknown";
/** False for a field schedule discovery could not fill (`/me/exam-schedules` sends no subject or duration). */
export const known = (value: string | null | undefined): value is string => Boolean(value) && value !== UNKNOWN;
/** A field discovery could not fill, as "" so sentences and the card leave it out. */
export const orEmpty = (value: string): string => (known(value) ? value : "");
/** The exam's label for a sentence: its name, then its subject code when the exam service gave one. */
export const examLabel = (exam: { examName: string; subjectCode: string }): string =>
  [exam.examName, exam.subjectCode].filter(known).join(" · ");
