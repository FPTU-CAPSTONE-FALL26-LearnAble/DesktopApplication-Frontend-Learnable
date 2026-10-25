import { Check, Lock, TriangleAlert } from "lucide-react";
import type { Phase } from "../machine/types";
import { deviceCheck as t } from "../strings";

/**
 * Thanh bước ở đáy màn: Camera · Speakers · Ready. Bước đang làm: nền trắng + vạch
 * primary phía trên (đỏ khi lỗi) + chữ đậm; bước đã qua có ✓; màn lỗi khóa các
 * bước sau. Tín hiệu không phụ thuộc màu (BR-09): icon + chữ "(locked)" / "problem".
 */
type Seg = {
  active: boolean;
  mark: "check" | "warn" | null;
  locked: boolean;
};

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
  const box = seg.active
    ? `border-t-4 bg-background font-semibold text-foreground ${
        seg.mark === "warn" ? "border-destructive" : "border-primary"
      }`
    : `mt-1 bg-secondary ${seg.mark === "check" ? "text-foreground" : "text-muted-foreground"}`;
  return (
    <li
      aria-current={seg.active ? "step" : undefined}
      className={`flex min-h-16 flex-1 items-center justify-center gap-2.5 px-2 py-2 text-base ${box}`}
    >
      {seg.mark === "check" ? (
        <Check aria-hidden className="size-4.5 text-success-foreground" strokeWidth={3} />
      ) : null}
      {seg.mark === "warn" ? (
        <TriangleAlert aria-hidden className="size-4.5 text-destructive" strokeWidth={2.5} />
      ) : null}
      {seg.locked ? <Lock aria-hidden className="size-4" /> : null}
      <span>
        {label}
        {seg.mark === "warn" ? ` — ${t.ui.stepProblem}` : null}
        {seg.locked ? ` (${t.ui.locked})` : null}
        {seg.mark === "check" && !seg.active ? (
          <span className="sr-only">, {t.ui.stepDone}</span>
        ) : null}
      </span>
    </li>
  );
}

export function StepBar({ phase }: { phase: Phase }) {
  const [camera, speakers, ready] = segmentsFor(phase);
  return (
    <nav
      aria-label={t.ui.stepsLabel}
      className="border-t border-border bg-background"
    >
      <ol className="m-0 flex list-none gap-0.5 px-0.5">
        <Segment label={`1 · ${t.ui.steps.camera}`} seg={camera} />
        <Segment label={`2 · ${t.ui.steps.speakers}`} seg={speakers} />
        <Segment label={t.ui.steps.ready} seg={ready} />
      </ol>
    </nav>
  );
}
