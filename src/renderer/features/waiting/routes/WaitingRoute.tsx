import { LoaderCircle } from "lucide-react";
import { announce } from "@/shared/a11y/announcer";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import { useKeymap } from "@/lib/keymap/useKeymap";
import { Card } from "@/shared/ui/primitives";
import { deviceCheck as t } from "@/features/device-check/strings";
import { AssessmentPlayerShell } from "@/shared/ui/patterns/exam/AssessmentPlayerShell";
import { ScreenName } from "@/features/device-check/components/ScreenName";
import { KeyHints } from "@/features/device-check/components/KeyHints";
import { StatusBand } from "@/features/device-check/components/StatusBand";

/**
 * SCR-22 Exam Waiting Screen (Report 3 §3.2.3) — dựng theo canvas: thanh trên
 * cùng (đã kết nối), thẻ chữ lớn với thông tin ca thi, dải trạng thái MSG12 tông
 * info + loader. BẢN TỐI THIỂU: luồng thời gian thực MSG11 → MSG13 qua WebSocket
 * là subtask riêng. TODO(FFCB): nối dữ liệu phiên thi thật.
 */
export function WaitingRoute() {
  const w = t.waiting;
  useRouteAnnouncer(t.waitingPageTitle, w.title);
  useKeymap((action) => {
    if (action.kind === "repeat") announce(w.status);
  });

  const rows = [
    [w.subjectLabel, w.subjectValue],
    [w.shiftLabel, w.shiftValue],
    [w.roomLabel, w.roomValue],
    [w.seatLabel, w.seatValue],
  ] as const;

  return (
    <AssessmentPlayerShell
      candidate={t.ui.topbar.candidate}
      status={
        <span className="flex items-center gap-2">
          <span aria-hidden className="size-2 rounded-full bg-success-foreground" />
          {t.ui.topbar.connected} · {t.ui.topbar.examMeta}
        </span>
      }
      trailing={<ScreenName>{t.ui.topbar.waiting}</ScreenName>}
      footer={
        <footer className="shrink-0">
          <KeyHints items={[{ keys: "Ctrl + 5", label: w.repeat }]} />
        </footer>
      }
    >
      {/* Chỉ vùng nội dung cuộn; header/footer đứng yên. */}
      <main id="main" className="flex min-h-0 flex-1 overflow-y-auto px-6 py-10">
        <div className="m-auto w-full max-w-4xl">
          <Card className="w-full gap-0 rounded-2xl py-0 text-base">
            <div className="flex flex-col gap-7 p-10">
              <h1
                tabIndex={-1}
                className="text-base font-bold tracking-tight outline-none"
              >
                {w.examName}
              </h1>
              <dl className="m-0 flex flex-col border-t border-border">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-wrap gap-x-6 gap-y-2 border-b border-border py-4.5 text-base"
                  >
                    <dt className="w-45 shrink-0 font-semibold">{label}</dt>
                    <dd className="m-0 min-w-60 flex-1">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <StatusBand
              tone="info"
              icon={<LoaderCircle className="motion-safe:animate-spin" />}
            >
              <span className="text-base">{w.status}</span>
            </StatusBand>
          </Card>
        </div>
      </main>
    </AssessmentPlayerShell>
  );
}
