import { useId } from "react";
import { cn } from "@/shared/ui/cn";

export interface ExamDetailItem {
  label: string;
  value: string;
  /** Mã phòng, ghế… hiển thị font mono (DESIGN.md: academic data). */
  mono?: boolean;
}

/**
 * Khối thông tin ca thi (TD-02, TD-03): mã môn, tên bài thi, một dòng thời gian
 * tùy chọn, rồi lưới ô nhãn/giá trị.
 */
export function ExamDetails({
  code,
  title,
  meta,
  items,
  columns = 2,
}: {
  code: string;
  title: string;
  meta?: string;
  items: ExamDetailItem[];
  columns?: 2 | 3;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex max-w-215 flex-col gap-4.5 rounded-lg border border-foreground/40 px-7 py-6"
    >
      <div className="flex flex-col gap-1">
        <span className="font-mono text-base font-semibold text-muted-foreground">{code}</span>
        <h2 id={headingId} className="m-0 text-2xl/snug font-semibold">
          {title}
        </h2>
      </div>
      {meta ? <p className="m-0 text-xl">{meta}</p> : null}
      <dl className={cn("m-0 grid gap-3", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {items.map((item) => (
          <div key={item.label} className="rounded-md bg-secondary px-4 py-3">
            <dt className="text-base font-semibold text-muted-foreground">{item.label}</dt>
            <dd className={cn("m-0 text-2xl font-semibold", item.mono && "font-mono")}>
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
