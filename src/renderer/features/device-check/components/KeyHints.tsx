import { Kbd } from "@/shared/ui/primitives";
import { deviceCheck as t } from "@/strings";

/**
 * Hàng gợi ý phím tắt ở đáy màn, NẰM DƯỚI thanh bước (canvas). Chip là trang trí;
 * screen reader chỉ đọc nhãn hành động — phím tắt thật đã có trên từng nút.
 */
export function KeyHints({
  items,
}: {
  items: { keys: string; label: string }[];
}) {
  return (
    <div
      role="group"
      aria-label={t.ui.hints.label}
      className="flex min-h-[3.25em] flex-wrap items-center justify-center gap-x-8 gap-y-3 border-t-2 border-input-border bg-background px-6 py-2 text-base text-muted-foreground"
    >
      {items.map((item) => (
        <span
          key={item.keys + item.label}
          className="inline-flex items-center gap-[0.625em]"
        >
          <Kbd size="exam" aria-hidden>
            {item.keys}
          </Kbd>
          {item.label}
        </span>
      ))}
    </div>
  );
}
