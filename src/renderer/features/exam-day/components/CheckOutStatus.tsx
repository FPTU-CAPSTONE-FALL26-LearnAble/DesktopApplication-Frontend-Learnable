import { useEffect, useRef } from "react";
import { CircleCheck, Clock } from "lucide-react";
import { Button } from "@/shared/ui/primitives/button";
import { announce } from "@/shared/a11y/announcer";
import { testDay } from "@/strings";
import { StatusBanner } from "./StatusBanner";
import { useTestDayState } from "../store/testDayStore";
import { checkOutWatcher, signOutAll } from "../runtime";

const t = testDay.checkOut;

/** What to do after submitting: wait for the lecturer's check-out, then sign out. */
export function CheckOutPanel({ checkedOut, onSignOut }: { checkedOut: boolean; onSignOut: () => void }) {
  // Said once when the lecturer checks the student out; the waiting line is on screen from the start.
  const was = useRef(checkedOut);
  useEffect(() => {
    if (checkedOut && !was.current) announce(t.checkedOut);
    was.current = checkedOut;
  }, [checkedOut]);
  return <section aria-label={t.label} className="flex flex-col items-start gap-4">
    <StatusBanner tone={checkedOut ? "success" : "info"} icon={checkedOut ? <CircleCheck /> : <Clock />}>
      {checkedOut ? t.checkedOut : t.waiting}
    </StatusBanner>
    {checkedOut ? <Button size="xl" onClick={onSignOut}>{testDay.common.logOut}</Button> : null}
  </section>;
}

/** The receipt's next step, kept current from the student's entry status while it is on screen. */
export function CheckOutStatus() {
  const checkedOut = useTestDayState((s) => s.context.entryStatus?.state === "CheckedOut");
  useEffect(() => checkOutWatcher.watch(), []);
  return <CheckOutPanel checkedOut={checkedOut} onSignOut={() => void signOutAll()} />;
}
