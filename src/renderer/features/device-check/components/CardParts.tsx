import { createContext, useContext, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button, Kbd } from "@/shared/ui/primitives";

/**
 * Các mảnh dùng chung trong thẻ device check (canvas): tiêu đề, nút chính, danh
 * sách kết quả và danh sách nhãn/giá trị. Không chứa logic — chỉ bố cục + ngữ nghĩa.
 */

/**
 * true khi device check nằm trong khung test-day (TD-04): nút chính (và các nút
 * trả lời / hẹn giờ) đã ở footer (quy tắc S-4 "một nút chính, không đổi chỗ")
 * nên các nút đó trong nội dung ẩn đi.
 */
export const EmbeddedContext = createContext(false);

/** Nút chính của màn (Ctrl+Enter) — size `xl` của codebase, chip phím trên nền primary. */

export function ActionBar({
  onClick,
  label,
  keys = "Ctrl + Enter",
  shortcut = "Control+Enter",
  disabled,
}: {
  onClick: () => void;
  label: string;
  keys?: string;
  shortcut?: string;
  disabled?: boolean;
}) {
  const hidden = useContext(EmbeddedContext);
  if (hidden) return null;
  return (
    <div className="flex pt-2">
      <Button
        size="xl"
        onClick={onClick}
        disabled={disabled}
        aria-keyshortcuts={shortcut}
      >
        {label}
        <Kbd size="exam" aria-hidden>
          {keys}
        </Kbd>
      </Button>
    </div>
  );
}

/** Danh sách kết quả: mỗi dòng nhãn + giá trị, badge ✓ (hoặc icon trung tính). */
export function ResultList({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  // A <dl> has no role a name can attach to, so screen readers drop its aria-label; the named group carries it.
  return (
    <div role="group" aria-label={label}>
      <dl className="m-0 flex flex-col border-t border-border">
        {children}
      </dl>
    </div>
  );
}

export function ResultRow({
  label,
  children,
  icon,
  strongLabel,
}: {
  label: string;
  children: ReactNode;
  /** Mặc định: badge ✓ thành công. Truyền icon khác cho kết quả trung tính, `null` để bỏ. */
  icon?: ReactNode;
  strongLabel?: boolean;
}) {
  return (
    <div data-readable className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-4">
      <dt
        className={`w-[9em] shrink-0 text-base ${strongLabel ? "font-semibold" : ""}`}
      >
        {label}
      </dt>
      <dd className="m-0 flex items-center gap-[0.625em] text-base font-medium">
        {icon !== undefined ? icon : (
          <span
            aria-hidden
            className="flex size-[1.75em] shrink-0 items-center justify-center rounded-full bg-success text-success-foreground"
          >
            <Check className="size-[1em]" strokeWidth={3} />
          </span>
        )}
        {children}
      </dd>
    </div>
  );
}

/** Danh sách nhãn/giá trị cho màn lỗi (Problem / tried / How to fix). */
export function KeyValueList({ children }: { children: ReactNode }) {
  return (
    <dl className="m-0 flex flex-col border-t border-border">{children}</dl>
  );
}

export function KeyValueRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div data-readable className="flex flex-wrap gap-x-6 gap-y-2 border-b border-border py-4.5">
      <dt className="w-[9em] shrink-0 text-base font-semibold">{label}</dt>
      <dd className="m-0 min-w-[15em] flex-1 text-base">{children}</dd>
    </div>
  );
}

export function FixSteps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-6">
      {steps.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  );
}
