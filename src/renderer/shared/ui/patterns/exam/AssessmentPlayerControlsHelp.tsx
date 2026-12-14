/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { Fragment, type ReactNode } from "react";
import { Kbd, KbdGroup } from "@/shared/ui/primitives/kbd";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/ui/primitives/table";
import { vi } from "@/shared/strings/vi";

/** One keyboard shortcut: what it does and its keys, in the order they are held ("Ctrl", "Shift", "N"). */
export interface PlayerKeyControl {
  action: string;
  keys: string[];
}

/** One hand gesture: what it does and the gesture's name. */
export interface PlayerGestureControl {
  action: string;
  gesture: string;
}

/**
 * The controls that work in this attempt, as the host has them: the student's own shortcuts and the gestures in force.
 * The host builds the lists from the settings it applies, so the help never lists a control that does nothing.
 */
export interface PlayerControls {
  keyboard: PlayerKeyControl[];
  /** Null: gesture input is off for this exam. */
  gestures: PlayerGestureControl[] | null;
  /** Further lines under the lists, such as why gestures cannot be used on this computer. */
  notes?: string[];
}

/** The "Keyboard and gestures" view of the player options: what each control does, read before or during the attempt. */
export function AssessmentPlayerControlsHelp({ controls }: { controls: PlayerControls }) {
  const strings = vi.exam.player;
  return (
    <div
      role="region"
      aria-label={strings.controls}
      // A scrollable area with no focusable children must be focusable to be scrolled by keyboard.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className="mx-auto flex min-h-0 w-full max-w-2xl flex-col gap-6 overflow-y-auto pb-6 font-sans text-base text-foreground focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring focus-visible:outline-solid"
    >
      <section aria-labelledby="player-controls-keyboard" className="flex flex-col gap-2">
        <h3 id="player-controls-keyboard" className="m-0 text-lg font-semibold">
          {strings.controlsKeyboard}
        </h3>
        {controls.keyboard.length ? (
          <ControlTable
            labelledBy="player-controls-keyboard"
            columnLabel={strings.controlsKeys}
            rows={controls.keyboard.map(({ action, keys }) => ({
              action,
              control: (
                <>
                <span className="sr-only">{keys.join(" + ")}</span>
                <KbdGroup aria-hidden>
                  {keys.map((key, index) => (
                    <Fragment key={`${key}-${index}`}>
                      {index ? <span aria-hidden>+</span> : null}
                      <Kbd size="exam">{key}</Kbd>
                    </Fragment>
                  ))}
                </KbdGroup>
                </>
              ),
            }))}
          />
        ) : (
          <p className="m-0">{strings.controlsNoKeyboard}</p>
        )}
      </section>

      <section aria-labelledby="player-controls-gestures" className="flex flex-col gap-2">
        <h3 id="player-controls-gestures" className="m-0 text-lg font-semibold">
          {strings.controlsGestures}
        </h3>
        {controls.gestures?.length ? (
          <ControlTable
            labelledBy="player-controls-gestures"
            columnLabel={strings.controlsGesture}
            rows={controls.gestures.map(({ action, gesture }) => ({ action, control: gesture }))}
          />
        ) : (
          <p className="m-0">{strings.controlsGesturesOff}</p>
        )}
      </section>

      <ul className="m-0 flex list-disc flex-col gap-1 pl-6">
        {(controls.notes ?? []).map((note) => (
          <li key={note}>{note}</li>
        ))}
        <li>{strings.controlsSubmitNote}</li>
      </ul>
    </div>
  );
}

function ControlTable({
  labelledBy,
  columnLabel,
  rows,
}: {
  labelledBy: string;
  columnLabel: string;
  rows: { action: string; control: ReactNode }[];
}) {
  return (
    <div className="overflow-hidden rounded border border-border bg-background">
      <Table aria-labelledby={labelledBy}>
        <TableHeader>
          <TableRow className="border-b border-border bg-player-table-header hover:bg-player-table-header">
            <TableHead scope="col" className="pl-5 font-semibold text-muted-foreground">
              {vi.exam.player.controlsAction}
            </TableHead>
            <TableHead scope="col" className="pr-5 font-semibold text-muted-foreground">
              {columnLabel}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ action, control }) => (
            <TableRow key={action}>
              <TableCell className="pl-5 text-base whitespace-normal text-foreground">{action}</TableCell>
              <TableCell className="pr-5 text-base text-foreground">{control}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
