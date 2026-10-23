import { deviceCheck as t } from "../strings";

/**
 * Thanh trên cùng: mã + tên sinh viên, tên màn ở bên phải. Dòng "Connected · kỳ
 * thi · ca" CHỈ hiện khi đã kết nối phiên thi (SCR-22) — trong device check sinh
 * viên chưa kết nối. TODO(FFCB): nối dữ liệu phiên thi thật — hiện là placeholder.
 */
export function ExamTopBar({
  screen,
  showConnection = false,
}: {
  screen: string;
  showConnection?: boolean;
}) {
  return (
    <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-4 border-b border-border bg-background py-2 pr-4 pl-6">
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="font-medium text-muted-foreground">
          {t.ui.topbar.studentId}
        </span>
        {showConnection ? (
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2 rounded-full bg-success-foreground"
            />
            {t.ui.topbar.connected} · {t.ui.topbar.examMeta}
          </span>
        ) : null}
      </div>
      <span className="text-sm font-medium text-muted-foreground">{screen}</span>
    </header>
  );
}
