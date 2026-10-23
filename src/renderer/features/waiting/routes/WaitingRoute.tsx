import type { ReactNode } from "react";
import { announce } from "@/shared/a11y/announcer";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import {
  Card,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/shared/ui/primitives";
import { deviceCheck as t } from "@/features/device-check/strings";

/**
 * SCR-22 Exam Waiting Screen (Report 3 §3.2.3) — dựng theo wireframe bằng Card +
 * Table shadcn: thanh trên cùng, dải tiêu đề thẻ, bảng thông tin ca thi, dải
 * trạng thái MSG12, ghi chú chân. BẢN TỐI THIỂU: luồng thời gian thực MSG11 →
 * MSG13 qua WebSocket là subtask riêng. TODO(FFCB): nối dữ liệu phiên thi thật.
 */
export function WaitingRoute() {
  const w = t.waiting;
  useRouteAnnouncer(t.waitingPageTitle, w.title);
  useKeymap((action) => {
    if (action.kind === "repeat") announce(w.status);
  });

  const checkedInAt = new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border bg-card px-6 py-3">
        <div className="flex flex-col leading-tight">
          <span className="font-bold">{t.ui.topbar.studentId}</span>
          <span className="text-sm text-muted-foreground">
            {t.ui.topbar.connected}{" "}
            <span aria-hidden className="text-foreground">
              ●
            </span>{" "}
            · {t.ui.topbar.examMeta}
          </span>
        </div>
        <span className="text-sm text-muted-foreground">{t.ui.topbar.waiting}</span>
      </header>

      <main id="main" className="flex flex-1 items-center justify-center p-6">
        <Card className="w-full max-w-3xl gap-0 overflow-hidden rounded-none border-border py-0 shadow-none">
          <div className="flex items-center justify-between bg-muted px-6 py-3 text-sm text-muted-foreground">
            <span>{w.banner}</span>
            <span>{w.checkedInAt(checkedInAt)}</span>
          </div>

          <div className="px-10 pt-8 pb-5 text-center">
            <h1 tabIndex={-1} className="text-3xl font-bold">
              {w.examName}
            </h1>
          </div>

          <div className="px-10">
            <Table>
              <TableBody>
                <Row label={w.subjectLabel}>{w.subjectValue}</Row>
                <Row label={w.shiftLabel}>{w.shiftValue}</Row>
                <Row label={w.roomLabel}>{w.roomValue}</Row>
                <Row label={w.seatLabel}>{w.seatValue}</Row>
              </TableBody>
            </Table>
          </div>

          <div
            aria-live="polite"
            className="bg-muted px-10 py-4 text-center text-lg"
          >
            {w.status}
          </div>
          <p className="px-10 py-4 text-center text-sm text-muted-foreground">
            {w.footnote}
          </p>
        </Card>
      </main>

      <div className="flex items-center justify-center gap-1.5 border-t border-border bg-card px-6 py-3 text-sm text-muted-foreground">
        <kbd
          aria-hidden
          className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 text-sm font-medium text-foreground"
        >
          Ctrl + 5
        </kbd>
        {w.repeat}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TableRow>
      <TableHead
        scope="row"
        className="h-auto w-56 bg-muted align-top font-semibold whitespace-normal text-foreground"
      >
        {label}
      </TableHead>
      <TableCell className="align-top whitespace-normal">{children}</TableCell>
    </TableRow>
  );
}
