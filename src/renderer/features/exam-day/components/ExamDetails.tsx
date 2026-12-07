import { useId } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/ui/primitives/card";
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
  /** Left out when discovery has no subject code. */
  code?: string;
  title: string;
  meta?: string;
  items: ExamDetailItem[];
  columns?: 2 | 3;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mx-auto w-full max-w-[53.75em]">
      <Card size="sm" className="border-2 border-input-border text-base ring-0">
        <CardHeader data-readable className="gap-[0.25em]">
          {code ? (
            <CardDescription className="font-mono text-base font-semibold">
              {code}
            </CardDescription>
          ) : null}
          <CardTitle>
            <h2 id={headingId} className="m-0 text-xl/snug font-semibold">
              {title}
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {meta ? <p className="m-0 text-base">{meta}</p> : null}
          <dl
            className={cn(
              "m-0 grid gap-[0.75em]",
              // Giữ 2/3 cột ở cỡ chữ thường; chữ lớn thì ô không dưới 10em, tự xuống hàng.
              columns === 3
                ? "grid-cols-[repeat(auto-fill,minmax(max(10em,calc((100%-1.5em)/3)),1fr))]"
                : "grid-cols-[repeat(auto-fill,minmax(max(10em,calc((100%-0.75em)/2)),1fr))]",
            )}
          >
            {items.map((item) => (
              <div
                data-readable
                key={item.label}
                className="rounded-md bg-secondary px-[1em] py-[0.75em]"
              >
                <dt className="text-base font-semibold text-muted-foreground">
                  {item.label}
                </dt>
                <dd
                  className={cn(
                    "m-0 text-xl font-semibold",
                    item.mono && "font-mono",
                  )}
                >
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
    </section>
  );
}
