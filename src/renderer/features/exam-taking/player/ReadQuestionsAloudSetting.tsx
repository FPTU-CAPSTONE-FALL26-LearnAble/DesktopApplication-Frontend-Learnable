import { useEffect, useState } from "react";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/shared/ui/primitives/field";
import { Switch } from "@/shared/ui/primitives/switch";
import { screenReaderActive } from "@/api/examAudio";
import { questionReadingStore, useQuestionReading } from "@/features/a11y-profile";
import { examPlayer } from "@/strings";

/**
 * "Read questions aloud when opened", shown in the player's Options menu. Until the student switches it, it shows what
 * the player does on its own: on while a screen reader is running.
 */
export function ReadQuestionsAloudSetting() {
  const chosen = useQuestionReading(s => s.readOnOpen);
  const [screenReader, setScreenReader] = useState(false);
  useEffect(() => {
    let current = true;
    void screenReaderActive().then(active => { if (current) setScreenReader(active); });
    return () => { current = false; };
  }, []);
  return <Field orientation="horizontal" className="min-h-11">
    <FieldContent>
      <FieldLabel htmlFor="read-questions-aloud" size="exam" className="font-semibold">{examPlayer.readOnOpen}</FieldLabel>
      <FieldDescription id="read-questions-aloud-hint" className="text-base">{examPlayer.readOnOpenHint}</FieldDescription>
    </FieldContent>
    <Switch
      id="read-questions-aloud"
      checked={chosen ?? screenReader}
      onCheckedChange={checked => questionReadingStore.getState().setReadOnOpen(checked)}
      aria-describedby="read-questions-aloud-hint"
    />
  </Field>;
}
