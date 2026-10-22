import { announce } from "@/shared/a11y/announcer";
import { Card } from "@/shared/ui/primitives/card";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { useKeymap } from "@/lib/keymap/useKeymap";

/**
 * SCR-22 Exam Waiting Screen (Report 3 §3.2.3) — BẢN TỐI THIỂU: nơi device check
 * điều hướng tới, hiện MSG12 tĩnh + bảng thông tin ca thi, Ctrl+5 đọc lại trạng
 * thái. Luồng thời gian thực MSG11 → MSG13 qua WebSocket là subtask riêng.
 */

const waiting = {
  pageTitle: "Exam waiting — LearnAble",
  title: "Exam waiting",
  // MSG12 (CLAUDE.md) — đã điểm danh, chờ giảng viên mở đề.
  status: "You are checked in. The exam will start when the lecturer opens it.",
  examName: "Exam",
  subject: "Subject",
  shift: "Shift",
  room: "Room",
  seat: "Seat",
  tbd: "—",
  hint: "Ctrl+5 repeat status",
};

export function WaitingRoute() {
  useRouteAnnouncer(waiting.pageTitle, waiting.title);
  // Ctrl+5 đọc lại trạng thái; các phím khác chưa dùng ở màn chờ.
  useKeymap((action) => {
    if (action.kind === "repeat") announce(waiting.status);
  });

  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 p-6"
    >
      <Card className="flex flex-col gap-5">
        <h1 tabIndex={-1} className="text-[length:var(--text-2xl)] font-bold">
          {waiting.title}
        </h1>

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          <dt className="font-medium">{waiting.examName}</dt>
          <dd>{waiting.tbd}</dd>
          <dt className="font-medium">{waiting.subject}</dt>
          <dd>{waiting.tbd}</dd>
          <dt className="font-medium">{waiting.shift}</dt>
          <dd>{waiting.tbd}</dd>
          <dt className="font-medium">{waiting.room}</dt>
          <dd>{waiting.tbd}</dd>
          <dt className="font-medium">{waiting.seat}</dt>
          <dd>{waiting.tbd}</dd>
        </dl>

        <p aria-live="polite" className="font-medium">
          {waiting.status}
        </p>
      </Card>

      <p className="text-center text-[var(--muted-foreground)]">{waiting.hint}</p>
    </main>
  );
}
