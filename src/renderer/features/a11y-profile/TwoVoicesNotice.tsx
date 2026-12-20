import { useEffect, useState } from "react";
import { watchScreenReader } from "@/api/screenReader";
import { Button } from "@/shared/ui/primitives/button";
import { readAloudControl } from "@/strings";
import { useA11ySettings } from "./store/a11ySettings";
import { setReadAloud } from "./readAloudControl";

const t = readAloudControl.twoVoices;

/** Where focus goes when the notice that held it closes: the screen's heading, else its main area. */
function focusScreen() {
  const target = document.querySelector<HTMLElement>("main h1, h1") ?? document.querySelector<HTMLElement>("main");
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus();
}

/**
 * While Read aloud is on and a screen reader runs, says the student may hear two voices and offers to turn Read aloud
 * off. Nothing changes by itself: the check can be wrong (another tool can look like a screen reader). Keeping it on
 * hides the notice until either stops and starts again. Outside the router so it shows on every screen.
 */
export function TwoVoicesNotice({ watch = watchScreenReader }: { watch?: typeof watchScreenReader }) {
  const readAloud = useA11ySettings((s) => s.readAloud);
  const [reader, setReader] = useState(false);
  const [kept, setKept] = useState(false);
  useEffect(() => watch(setReader), [watch]);
  const both = readAloud && reader;
  useEffect(() => { if (!both) setKept(false); }, [both]);
  if (!both || kept) return null;

  const close = (turnOff: boolean) => {
    const hadFocus = document.activeElement?.closest("[data-two-voices]") !== null && document.activeElement !== document.body;
    // The screen reader says it went off; the computer voice would only add a second voice.
    if (turnOff) setReadAloud(false, { speakOff: false });
    else setKept(true);
    if (hadFocus) queueMicrotask(focusScreen);
  };

  return (
    <section data-two-voices aria-label={t.label} className="flex flex-wrap items-center gap-4 border-b border-border bg-muted px-6 py-3 text-base text-foreground">
      {/* Screen reader announces this alert; skip Read aloud so the two-voices warning is not spoken twice. */}
      <p role="alert" data-no-read-aloud className="m-0 flex-1">{t.message}</p>
      <div className="flex gap-3">
        <Button size="exam" onClick={() => close(true)}>{t.turnOff}</Button>
        <Button size="exam" variant="outline" onClick={() => close(false)}>{t.keep}</Button>
      </div>
    </section>
  );
}
