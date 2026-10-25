import { createContext, useContext, type ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Button, Kbd } from "@/shared/ui/primitives";

/**
 * Các mảnh dùng chung trong thẻ device check (canvas): tiêu đề, nút chính, danh
 * sách kết quả và danh sách nhãn/giá trị. Không chứa logic — chỉ bố cục + ngữ nghĩa.
 */

/**
 * true khi device check nằm trong khung test-day (TD-04): màn đã có <h1> riêng
 * nên tiêu đề thẻ thành <h2>, và nút chính đã ở footer (quy tắc S-4 "một nút
 * chính, không đổi chỗ") nên ActionBar trong thẻ ẩn đi.
 */
export const EmbeddedContext = createContext(false);

export function CardHeader({
  title,
  lead,
  warn,
}: {
  title: string;
  lead?: string;
  warn?: boolean;
}) {
  const Heading = useContext(EmbeddedContext) ? "h2" : "h1";
  return (
    <div className="flex flex-col gap-2.5 px-10 pt-10">
      <Heading
        tabIndex={-1}
        className="flex items-center gap-3 text-base font-medium outline-none"
      >
        {warn ? (
          <TriangleAlert
            aria-hidden
            className="size-[2.25em] shrink-0 text-destructive"
          />
        ) : null}
        {title}
      </Heading>
      {lead ? (
        <p className="max-w-prose text-base text-muted-foreground">{lead}</p>
      ) : null}
    </div>
  );
}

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
    <div className="flex justify-center px-10 pt-7 pb-8">
      <Button
        size="xl"
        onClick={onClick}
        disabled={disabled}
        aria-keyshortcuts={shortcut}
      >
        {label}
        <Kbd size="exam" aria-hidden className="bg-background text-foreground">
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
  return (
    <dl aria-label={label} className="m-0 flex flex-col border-t border-border">
      {children}
    </dl>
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
  /** Mặc định: badge ✓ thành công. Truyền icon khác cho kết quả trung tính. */
  icon?: ReactNode;
  strongLabel?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border py-4">
      <dt
        className={`w-[16em] shrink-0 text-base ${strongLabel ? "font-semibold" : ""}`}
      >
        {label}
      </dt>
      <dd className="m-0 flex items-center gap-[0.625em] text-base font-medium">
        {icon ?? (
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
    <div className="flex flex-wrap gap-x-6 gap-y-2 border-b border-border py-4.5">
      <dt className="w-[12.5em] shrink-0 text-base font-semibold">{label}</dt>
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
