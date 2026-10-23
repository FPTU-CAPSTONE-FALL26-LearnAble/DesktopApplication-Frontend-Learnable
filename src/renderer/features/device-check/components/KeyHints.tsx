import { Keycap } from "./Keycap";

/** Hàng gợi ý phím tắt ở đáy màn (wireframe). Trang trí — screen reader bỏ qua chip. */
export function KeyHints({
  items,
}: {
  items: { keys: string; label: string }[];
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-6 py-3 text-sm text-muted-foreground">
      {items.map((item) => (
        <span
          key={item.keys + item.label}
          className="inline-flex items-center gap-1.5"
        >
          <Keycap>{item.keys}</Keycap> {item.label}
        </span>
      ))}
    </div>
  );
}
