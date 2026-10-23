import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  Button,
  Card,
  Label,
  Progress,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives";
import { useRouteAnnouncer } from "@/shared/a11y/useRouteAnnouncer";
import type {
  CameraErrorReason,
  DeviceInfo,
  Phase,
  Ports,
} from "../machine/types";
import { useDeviceCheck } from "../hooks/useDeviceCheck";
import { deviceCheck as t } from "../strings";
import { ExamTopBar } from "../components/ExamTopBar";
import { StepBar } from "../components/StepBar";
import { KeyHints } from "../components/KeyHints";
import { Keycap } from "../components/Keycap";

/**
 * SCR-21 Device Check (FR-37) — dựng theo docs/wireframes bằng primitive shadcn
 * của dự án (Card, Table, Select, Label, Progress, Button). Một cột: tiêu đề →
 * nội dung → dải trạng thái → hành động chính; thanh bước + gợi ý phím ở đáy. Mọi
 * phím Ctrl đều có control thật (BR-09); CHỈ có đường sang SCR-22 ở `done`.
 * `ports` inject được để test render.
 */
export function DeviceCheckRoute({ ports }: { ports?: Ports } = {}) {
  const navigate = useNavigate();
  useRouteAnnouncer(t.pageTitle, t.ui.intro.title);
  const dc = useDeviceCheck({
    ports,
    onDone: () => navigate("/cho-thi", { replace: true }),
  });
  const isError = dc.phase === "cameraError" || dc.phase === "audioError";

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <ExamTopBar screen={t.ui.topbar.deviceCheck} />
      <main id="main" className="flex flex-1 items-center justify-center p-6">
        <Card
          className={`w-full max-w-3xl gap-0 overflow-hidden rounded-none py-0 shadow-none ${
            isError ? "border-2 border-foreground" : "border-border"
          }`}
        >
          <PhaseContent dc={dc} />
        </Card>
      </main>
      <StepBar phase={dc.phase} />
      <KeyHints items={hintsFor(dc.phase)} />
    </div>
  );
}

type Dc = ReturnType<typeof useDeviceCheck>;

function PhaseContent({ dc }: { dc: Dc }) {
  const c = dc.context;

  switch (dc.phase) {
    case "intro":
      return (
        <>
          <Header title={t.ui.intro.title} lead={t.ui.intro.lead} />
          <div className="px-10">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted hover:bg-muted">
                  <TableHead>{t.ui.intro.colStep}</TableHead>
                  <TableHead>{t.ui.intro.colCheck}</TableHead>
                  <TableHead>{t.ui.intro.colWhat}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>1</TableCell>
                  <TableCell>{t.ui.steps.camera}</TableCell>
                  <TableCell className="whitespace-normal">
                    {t.ui.intro.rowCamera}
                  </TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>2</TableCell>
                  <TableCell>{t.ui.steps.speakers}</TableCell>
                  <TableCell className="whitespace-normal">
                    {t.ui.intro.rowSpeakers}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <StatusBand>{t.ui.intro.band}</StatusBand>
          <ActionBand
            onClick={dc.primary}
            label={t.ui.intro.start}
            keys="Ctrl + Enter"
            shortcut="Control+Enter"
          />
        </>
      );

    case "camera":
    case "cameraOk":
      return (
        <>
          <Header title={t.ui.camera.title} />
          <DeviceSelectRow
            label={t.ui.camera.selectLabel}
            devices={c.cameras}
            index={c.cameraIndex}
            defaultSuffix="auto-selected"
            onSelect={dc.selectCamera}
            onPrev={dc.prevDevice}
            onNext={dc.nextDevice}
          />
          <CameraPreview variant="ok" />
          <div className="px-10 pt-2">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted hover:bg-muted">
                  <TableHead>{t.ui.camera.colCheck}</TableHead>
                  <TableHead>{t.ui.camera.colResult}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>{t.ui.camera.imageReceived}</TableCell>
                  <TableCell>{t.ui.camera.passed}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>{t.ui.camera.personInFrame}</TableCell>
                  <TableCell>{t.ui.camera.personDetected}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>{t.ui.camera.handGesture}</TableCell>
                  <TableCell>
                    {c.result.gestureAvailable
                      ? t.ui.camera.gestureReady
                      : t.ui.camera.gestureKeyboard}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <StatusBand aria-live="polite">{t.ui.camera.band}</StatusBand>
          <ActionBand
            onClick={dc.primary}
            label={t.ui.camera.continue}
            keys="Ctrl + Enter"
            shortcut="Control+Enter"
            disabled={dc.phase === "camera"}
          />
        </>
      );

    case "cameraError":
      return (
        <>
          <Header title={t.ui.cameraError.title} lead={t.ui.cameraError.lead} warn />
          <CameraPreview variant="error" />
          <div className="px-10 pt-2">
            <Table>
              <TableBody>
                <KeyValueRow label={t.ui.cameraError.problemLabel}>
                  {c.errorReason
                    ? t.cameraReason(c.errorReason as CameraErrorReason)
                    : ""}
                </KeyValueRow>
                <KeyValueRow label={t.ui.cameraError.camerasTriedLabel}>
                  {c.cameras.length > 0
                    ? `${c.cameras.length} of ${c.cameras.length}: ${c.cameras
                        .map((d) => d.label)
                        .join(", ")}`
                    : t.ui.audioError.noneFound}
                </KeyValueRow>
                <KeyValueRow label={t.ui.cameraError.howToFixLabel}>
                  <ol className="list-decimal space-y-1 pl-5">
                    {t.ui.cameraError.fix.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ol>
                </KeyValueRow>
              </TableBody>
            </Table>
          </div>
          <StatusBand>{t.ui.cameraError.band(c.cameraAttempts)}</StatusBand>
          <ActionBand
            onClick={dc.primary}
            label={t.ui.cameraError.tryAgain}
            keys="Ctrl + Enter"
            shortcut="Control+Enter"
          />
        </>
      );

    case "audio":
      return (
        <>
          <Header title={t.ui.audio.title} lead={t.ui.audio.lead} />
          <DeviceSelectRow
            label={t.ui.audio.outputLabel}
            devices={c.outputs}
            index={c.outputIndex}
            defaultSuffix="system default"
            onSelect={dc.selectOutput}
            onPrev={dc.prevDevice}
            onNext={dc.nextDevice}
          />
          <div className="mx-10 mt-4 flex items-center gap-4 border border-dashed border-border px-4 py-4">
            <Button
              variant="outline"
              size="icon"
              onClick={dc.repeat}
              aria-label={t.ui.audio.play}
              aria-keyshortcuts="Control+5"
              className="h-12 w-12 rounded-full"
            >
              <span aria-hidden>▶</span>
            </Button>
            <div className="flex-1">
              <p>{t.ui.audio.playing(c.outputsTried.length + 1)}</p>
              <Progress value={50} className="mt-2 h-2" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 px-10 py-5">
            <Button
              onClick={dc.heard}
              aria-keyshortcuts="Control+1"
              className="h-auto min-h-[88px] flex-col gap-2 rounded-none text-base"
            >
              {t.ui.audio.yes}
              <Keycap>Ctrl + 1</Keycap>
            </Button>
            <Button
              variant="outline"
              onClick={dc.notHeard}
              aria-keyshortcuts="Control+2"
              className="h-auto min-h-[88px] flex-col gap-2 rounded-none text-base"
            >
              {t.ui.audio.no}
              <Keycap>Ctrl + 2</Keycap>
            </Button>
          </div>
          <StatusBand>{t.ui.audio.band}</StatusBand>
        </>
      );

    case "audioError": {
      const tried = c.outputs.filter((o) => c.outputsTried.includes(o.deviceId));
      return (
        <>
          <Header title={t.ui.audioError.title} lead={t.ui.audioError.lead} warn />
          <div className="px-10 pt-2">
            <Table>
              <TableBody>
                <KeyValueRow label={t.ui.audioError.outputsTriedLabel}>
                  {c.errorReason === "no-output" || tried.length === 0
                    ? t.ui.audioError.noneFound
                    : `${tried.length} of ${c.outputs.length}: ${tried
                        .map((d) => d.label)
                        .join(", ")}`}
                </KeyValueRow>
                <KeyValueRow label={t.ui.audioError.howToFixLabel}>
                  <ol className="list-decimal space-y-1 pl-5">
                    {t.ui.audioError.fix.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ol>
                </KeyValueRow>
              </TableBody>
            </Table>
          </div>
          <StatusBand>{t.ui.audioError.band(c.audioAttempts + 1)}</StatusBand>
          <ActionBand
            onClick={dc.primary}
            label={t.ui.audioError.tryAgain}
            keys="Ctrl + Enter"
            shortcut="Control+Enter"
          />
        </>
      );
    }

    case "done":
      return (
        <>
          <Header title={t.ui.done.title} />
          <div className="px-10">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted hover:bg-muted">
                  <TableHead>{t.ui.done.colDevice}</TableHead>
                  <TableHead>{t.ui.done.colResult}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>{t.ui.done.camera}</TableCell>
                  <TableCell>{t.ui.done.cameraResult}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>{t.ui.done.speakers}</TableCell>
                  <TableCell>{t.ui.done.speakersResult}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>{t.ui.done.input}</TableCell>
                  <TableCell>
                    {c.result.gestureAvailable
                      ? t.ui.done.inputGesture
                      : t.ui.done.inputKeyboard}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <StatusBand aria-live="polite">
            {t.ui.done.band(dc.countdown)}
          </StatusBand>
          <ActionBand
            onClick={dc.primary}
            label={t.ui.done.goNow}
            keys="Ctrl + Enter"
            shortcut="Control+Enter"
          />
        </>
      );

    default:
      return null;
  }
}

/* ── Chrome con trong thẻ ──────────────────────────────────────────────── */

function Header({
  title,
  lead,
  warn,
}: {
  title: string;
  lead?: string;
  warn?: boolean;
}) {
  return (
    <div className="px-10 pt-9 pb-5 text-center">
      <h1 tabIndex={-1} className="text-3xl font-bold">
        {warn ? (
          <span aria-hidden className="mr-2">
            ⚠
          </span>
        ) : null}
        {title}
      </h1>
      {lead ? (
        <p className="mx-auto mt-3 max-w-xl text-muted-foreground">{lead}</p>
      ) : null}
    </div>
  );
}

function StatusBand({
  children,
  ...rest
}: {
  children: ReactNode;
  "aria-live"?: "polite" | "assertive";
}) {
  return (
    <div className="bg-muted px-10 py-4 text-center" {...rest}>
      {children}
    </div>
  );
}

function ActionBand({
  onClick,
  label,
  keys,
  shortcut,
  disabled,
}: {
  onClick: () => void;
  label: string;
  keys: string;
  shortcut: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex justify-center px-10 py-6">
      <Button
        onClick={onClick}
        disabled={disabled}
        size="lg"
        aria-keyshortcuts={shortcut}
        className="h-auto min-h-[52px] gap-3 px-6 text-base"
      >
        {label} <Keycap>{keys}</Keycap>
      </Button>
    </div>
  );
}

function DeviceSelectRow({
  label,
  devices,
  index,
  defaultSuffix,
  onSelect,
  onPrev,
  onNext,
}: {
  label: string;
  devices: DeviceInfo[];
  index: number;
  defaultSuffix: string;
  onSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const selectId = `device-select-${label}`;
  const current = devices[index];
  const optionText = (d: DeviceInfo, i: number): string =>
    `${d.label} · ${i + 1} of ${devices.length}${
      i === 0 ? ` · ${defaultSuffix}` : ""
    }`;

  return (
    <div className="mx-10 mt-2 flex items-center gap-3 border border-border px-4 py-3">
      <Label htmlFor={selectId} className="font-semibold">
        {label}
      </Label>
      <Select
        value={current?.deviceId}
        onValueChange={(id) =>
          onSelect(devices.findIndex((d) => d.deviceId === id))
        }
      >
        {/* Hiển thị nhãn do ta kiểm soát (SelectValue có thể trống khi chưa mở). */}
        <SelectTrigger id={selectId} className="min-h-[44px] flex-1">
          <span className="truncate">
            {current ? optionText(current, index) : ""}
          </span>
        </SelectTrigger>
        <SelectContent>
          {devices.map((d, i) => (
            <SelectItem key={d.deviceId} value={d.deviceId}>
              {optionText(d, i)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className="text-sm text-muted-foreground">
        {t.ui.camera.switchLabel}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={onPrev}
        aria-label={`${t.ui.device.prev} ${label}`}
        aria-keyshortcuts="Control+ArrowLeft"
        className="min-h-[44px]"
      >
        Ctrl + ←
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={onNext}
        aria-label={`${t.ui.device.next} ${label}`}
        aria-keyshortcuts="Control+ArrowRight"
        className="min-h-[44px]"
      >
        Ctrl + →
      </Button>
    </div>
  );
}

function CameraPreview({ variant }: { variant: "ok" | "error" }) {
  return (
    <div
      aria-hidden
      className="relative mx-auto mt-3 h-52 w-80 border border-border bg-muted"
    >
      <svg
        className="absolute inset-0 h-full w-full text-border"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        <line x1="0" y1="0" x2="100" y2="100" stroke="currentColor" strokeWidth="0.5" />
        <line x1="100" y1="0" x2="0" y2="100" stroke="currentColor" strokeWidth="0.5" />
      </svg>
      {variant === "ok" ? (
        <>
          <div className="absolute left-1/2 top-1/2 flex h-32 w-24 -translate-x-1/2 -translate-y-1/2 items-start justify-center border border-dashed border-foreground/60 pt-2 text-sm">
            {t.ui.camera.personLabel(1)}
          </div>
          <span className="absolute bottom-1 left-2 text-xs text-muted-foreground">
            {t.ui.camera.previewLabel}
          </span>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
          {t.ui.cameraError.noImage}
        </div>
      )}
    </div>
  );
}

function KeyValueRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <TableRow>
      <TableHead
        scope="row"
        className="h-auto w-48 bg-muted align-top font-semibold whitespace-normal text-foreground"
      >
        {label}
      </TableHead>
      <TableCell className="align-top whitespace-normal">{children}</TableCell>
    </TableRow>
  );
}

/* ── Gợi ý phím theo từng màn (wireframe) ──────────────────────────────── */

function hintsFor(phase: Phase): { keys: string; label: string }[] {
  switch (phase) {
    case "intro":
      return [
        { keys: "Ctrl + Enter", label: t.ui.intro.start },
        { keys: "Ctrl + 5", label: "Repeat guide" },
      ];
    case "camera":
    case "cameraOk":
      return [
        { keys: "Ctrl + Enter", label: t.ui.camera.continue },
        { keys: "Ctrl + ← / →", label: "Switch camera" },
        { keys: "Ctrl + 5", label: "Repeat guide" },
      ];
    case "cameraError":
      return [
        { keys: "Ctrl + Enter", label: t.ui.cameraError.tryAgain },
        { keys: "Ctrl + 5", label: "Repeat message" },
      ];
    case "audio":
      return [
        { keys: "Ctrl + 1", label: "I hear it" },
        { keys: "Ctrl + 2", label: "I don’t hear it" },
        { keys: "Ctrl + 5", label: "Play sound again" },
        { keys: "Ctrl + ← / →", label: "Switch output" },
      ];
    case "audioError":
      return [
        { keys: "Ctrl + Enter", label: t.ui.audioError.tryAgain },
        { keys: "Ctrl + 5", label: "Repeat message" },
      ];
    case "done":
      return [
        { keys: "Ctrl + Enter", label: "Go now" },
        { keys: "Ctrl + 5", label: "Repeat message" },
      ];
    default:
      return [];
  }
}
