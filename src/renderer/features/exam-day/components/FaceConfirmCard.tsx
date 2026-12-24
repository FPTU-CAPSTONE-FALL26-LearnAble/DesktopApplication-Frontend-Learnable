import type { Ref } from "react";
import type { FaceMatch } from "@shared/contracts/auth";
import { Button } from "@/shared/ui/primitives/button";
import { testDay } from "@/strings";

const tf = testDay.faceSignIn;

export interface FaceConfirmCardProps {
  match: FaceMatch;
  /** Receives focus, so a screen reader reads the whole question: name, student code and university. */
  headingRef: Ref<HTMLHeadingElement>;
  onYes: () => void;
  onNo: () => void;
}

export function FaceConfirmCard({ match, headingRef, onYes, onNo }: FaceConfirmCardProps) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
      <h2 ref={headingRef} tabIndex={-1} className="m-0 text-xl font-semibold outline-none">
        {tf.confirmHeading(match.displayName, match.universityName, match.userCode || undefined)}
      </h2>
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={onYes}>
          {tf.confirmYes}
        </Button>
        <Button type="button" variant="outline" onClick={onNo}>
          {tf.confirmNo}
        </Button>
      </div>
    </div>
  );
}
