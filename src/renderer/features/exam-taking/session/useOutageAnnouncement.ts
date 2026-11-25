import { useEffect, useRef } from "react";
import { announce } from "@/shared/a11y/announcer";
import type { AttemptAnswersState } from "../answers/openAttemptAnswers";
import { examPlayerStrings } from "../strings";

/**
 * One spoken message per outage. When the lockdown reports the outage, the app's connectivity banner speaks for it,
 * so this screen says nothing. Otherwise the player's own offline notice speaks, and this says when saving resumes.
 */
export function useOutageAnnouncement(answers: AttemptAnswersState["status"], lockdownReportsOutage: boolean) {
  const offline = answers === "offline";
  const outageSpokenElsewhere = useRef(false);
  const wasOffline = useRef(false);
  useEffect(() => {
    if (offline && !wasOffline.current) outageSpokenElsewhere.current = lockdownReportsOutage;
    else if (offline && lockdownReportsOutage) outageSpokenElsewhere.current = true;
    const resumed = !offline && wasOffline.current && (answers === "saving" || answers === "saved");
    if (resumed && !outageSpokenElsewhere.current && !lockdownReportsOutage) announce(examPlayerStrings.backOnline);
    wasOffline.current = offline;
  }, [offline, lockdownReportsOutage, answers]);
}
