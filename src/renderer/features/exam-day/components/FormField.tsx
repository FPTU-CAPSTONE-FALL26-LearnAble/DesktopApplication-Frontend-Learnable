import { X } from "lucide-react";
import { Label } from "@/shared/ui/primitives/label";
import { testDay } from "../strings";

/** Một hàng nhãn + ô nhập; nhãn rộng 8.75em, ô nhập tối thiểu 16em rồi mới xuống dòng. */
export function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
      {/* Cao bằng ô nhập (2.5em) để nhãn vẫn thẳng hàng với ô khi có dòng lỗi bên dưới. */}
      <Label
        htmlFor={htmlFor}
        className="min-h-[2.5em] w-[8.75em] text-base font-semibold"
      >
        {label}
      </Label>
      <div className="flex min-w-[16em] flex-1 flex-col gap-1">{children}</div>
    </div>
  );
}

export function FieldError({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  return (
    <p id={id} className="m-0 flex items-center gap-[0.5em] text-base">
      <X
        aria-hidden
        className="size-[1.25em] shrink-0 text-destructive"
        strokeWidth={2.5}
      />
      <span>
        <span className="sr-only">{testDay.common.errorPrefix} </span>
        {children}
      </span>
    </p>
  );
}
