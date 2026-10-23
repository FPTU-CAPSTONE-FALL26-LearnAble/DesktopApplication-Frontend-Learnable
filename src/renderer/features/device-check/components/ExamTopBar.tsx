import { deviceCheck as t } from "../strings";

/**
 * Thanh trên cùng (wireframe): mã sinh viên + trạng thái kết nối · tên kỳ thi · ca,
 * và tên màn ở bên phải. TODO(FFCB): nối dữ liệu phiên thi thật — hiện là placeholder.
 */
export function ExamTopBar({ screen }: { screen: string }) {
  return (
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
      <span className="text-sm text-muted-foreground">{screen}</span>
    </header>
  );
}
