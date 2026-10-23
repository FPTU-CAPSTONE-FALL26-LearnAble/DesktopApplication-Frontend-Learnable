import type { Phase } from "../machine/types";
import { deviceCheck as t } from "../strings";

/**
 * Thanh bước ở đáy màn (wireframe): Camera · Speakers · Ready. Bước đang làm tô
 * đậm; bước đã qua có ✓; màn lỗi gắn ⚠ và khóa các bước sau — tín hiệu không phụ
 * thuộc màu (BR-09): dùng cả ✓ / ⚠ / "(locked)" lẫn nền đậm.
 */
type Seg = { active: boolean; mark: "check" | "warn" | null; locked: boolean };

const plain: Seg = { active: false, mark: null, locked: false };
const active: Seg = { active: true, mark: null, locked: false };
const activeWarn: Seg = { active: true, mark: "warn", locked: false };
const done: Seg = { active: false, mark: "check", locked: false };
const locked: Seg = { active: false, mark: null, locked: true };
const activeDone: Seg = { active: true, mark: "check", locked: false };

function segmentsFor(phase: Phase): [Seg, Seg, Seg] {
  switch (phase) {
    case "intro":
      return [plain, plain, plain];
    case "camera":
    case "cameraOk":
      return [active, plain, plain];
    case "cameraError":
      return [activeWarn, locked, locked];
    case "audio":
      return [done, active, plain];
    case "audioError":
      return [done, activeWarn, locked];
    case "done":
      return [done, done, activeDone];
    default:
      return [plain, plain, plain];
  }
}

function Segment({ label, seg }: { label: string; seg: Seg }) {
  const prefix = seg.mark === "check" ? "✓ " : seg.mark === "warn" ? "⚠ " : "";
  const suffix = seg.locked ? ` (${t.ui.locked})` : "";
  const tone = seg.active
    ? "bg-foreground font-semibold text-background"
    : seg.locked
      ? "text-muted-foreground"
      : "text-foreground";
  return (
    <div
      className={`flex-1 border-r border-border px-4 py-3 text-center last:border-r-0 ${tone}`}
      aria-current={seg.active ? "step" : undefined}
    >
      {prefix}
      {label}
      {suffix}
    </div>
  );
}

export function StepBar({ phase }: { phase: Phase }) {
  const [camera, speakers, ready] = segmentsFor(phase);
  return (
    <nav
      aria-label="Device check progress"
      className="flex border-t border-border bg-card"
    >
      <Segment label={`1 · ${t.ui.steps.camera}`} seg={camera} />
      <Segment label={`2 · ${t.ui.steps.speakers}`} seg={speakers} />
      <Segment label={t.ui.steps.ready} seg={ready} />
    </nav>
  );
}
