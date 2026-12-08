import { useEffect, useRef } from "react";
import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/primitives/dialog";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/shared/ui/primitives/alert-dialog";
import { announce } from "@/shared/a11y/announcer";
import type { Problem } from "../session/gates";
import { examPlayer } from "@/strings";

/**
 * A problem that stops the student answering, in the middle of the screen. It cannot be dismissed: it closes when the
 * problem is resolved.
 */
export function ProblemDialog({ problem }: { problem: Problem | null }) {
  return <AlertDialog open={Boolean(problem)} onOpenChange={() => {}}>
    {/* Focus goes to the dialog itself, so a screen reader or Read aloud says its title and message; a new problem
        mounts a new dialog and is read again. Radix would otherwise look for a Cancel button, which these have none of. */}
    {problem ? <AlertDialogContent key={problem.title}
      onOpenAutoFocus={event => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}>
      <AlertDialogHeader>
        <AlertDialogTitle>{problem.title}</AlertDialogTitle>
        <AlertDialogDescription>{problem.message}</AlertDialogDescription>
      </AlertDialogHeader>
      {problem.actions.length ? <AlertDialogFooter>
        {problem.actions.map(action => <Button key={action.label} onClick={action.onPress}>{action.label}</Button>)}
      </AlertDialogFooter> : null}
    </AlertDialogContent> : null}
  </AlertDialog>;
}

export function SubmitConfirmDialog({ open, onOpenChange, canConfirm, onConfirm, answeredCount, totalCount }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canConfirm: boolean;
  onConfirm: () => void;
  answeredCount: number;
  totalCount: number;
}) {
  const description = examPlayer.submitDialog.description(answeredCount, totalCount);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) announce(description, { assertive: true });
    wasOpen.current = open;
  }, [open, description]);

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent
      closeButtonSize="icon-exam"
      className="max-h-[calc(100dvh-2rem)] overflow-y-auto text-base sm:max-w-[min(calc(32rem*var(--text-scale)),calc(100vw-2rem))]"
    >
      <DialogHeader className="min-w-0 gap-3 pr-[calc(3rem*var(--text-scale))]">
        <DialogTitle className="text-xl font-semibold">{examPlayer.submitDialog.title}</DialogTitle>
        <DialogDescription className="text-base leading-relaxed">{description}</DialogDescription>
      </DialogHeader>
      <DialogFooter className="flex-wrap gap-3">
        <Button variant="outline" size="exam" className="whitespace-normal" onClick={() => onOpenChange(false)}>{examPlayer.submitDialog.continue}</Button>
        <Button variant="default" size="exam" className="whitespace-normal" disabled={!canConfirm} onClick={() => { onOpenChange(false); onConfirm(); }}>{examPlayer.submitDialog.confirm}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
