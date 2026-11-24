import { Button } from "@/shared/ui/primitives/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/shared/ui/primitives/dialog";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/shared/ui/primitives/alert-dialog";
import type { Problem } from "../machine/attemptProblem";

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

export function SubmitConfirmDialog({ open, onOpenChange, canConfirm, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canConfirm: boolean;
  onConfirm: () => void;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogTitle>Submit this attempt?</DialogTitle>
      <DialogDescription>Submission closes editing. Pending final answers will be sent with the same durable request until the server confirms their outcome.</DialogDescription>
      <Button onClick={() => onOpenChange(false)}>Continue exam</Button>
      <Button disabled={!canConfirm} onClick={() => { onOpenChange(false); onConfirm(); }}>Confirm submission</Button>
    </DialogContent>
  </Dialog>;
}
