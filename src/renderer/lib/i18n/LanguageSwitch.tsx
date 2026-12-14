import { Languages } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { language } from "@/strings";
import { vi } from "@/shared/strings/vi";
import { cn } from "@/shared/ui/cn";
import { chooseLocale } from "./languageShortcut";
import { useLocale, type Locale } from "./localeStore";

/** Each language is named in itself, so a student who reads only one of them can still find it. */
const LANGUAGES: readonly { locale: Locale; name: string }[] = [
  { locale: "en", name: "English" },
  { locale: "vi", name: "Tiếng Việt" },
];

/** Set when the switch itself changed the language, so the new screen gives focus back to it. */
let refocus = false;

/**
 * Two buttons, English and Tiếng Việt; the pressed one is the language in use. Alt+L does the same from anywhere.
 * Ported from the web app's switch. While the exam is under way the buttons stay in the Tab order but change
 * nothing, and say why.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const locale = useLocale((state) => state.locale);
  const locked = useLocale((state) => state.locked);
  const lockedId = useId();
  const t = vi.app.language;
  const pressed = useRef<HTMLButtonElement>(null);
  // The new screen first puts focus on its heading; take it back after that, so the student keeps their place.
  useEffect(() => {
    if (!refocus) return;
    // Cleared when it runs, not before: a development double mount cancels the first timer.
    const timer = setTimeout(() => { refocus = false; pressed.current?.focus(); }, 0);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div
      role="group"
      aria-label={t.label}
      aria-describedby={locked ? lockedId : undefined}
      // The new screen confirms the language itself (Providers), so no click sound here.
      data-feedback="self"
      className={cn("inline-flex items-center gap-2", className)}
    >
      <Languages aria-hidden className="size-6 shrink-0" strokeWidth={2.5} />
      {locked ? <span id={lockedId} className="sr-only">{language.locked}</span> : null}
      <div className="inline-flex rounded-md border-2 border-foreground">
        {LANGUAGES.map((choice) => {
          const active = choice.locale === locale;
          return (
            <button
              key={choice.locale}
              ref={active ? pressed : undefined}
              type="button"
              aria-pressed={active}
              aria-disabled={locked || undefined}
              aria-keyshortcuts={t.shortcut}
              onClick={() => {
                if (active && !locked) return;
                refocus = !locked;
                if (!chooseLocale(choice.locale)) refocus = false;
              }}
              className={cn(
                "inline-flex min-h-[calc(2.75rem*var(--text-scale))] min-w-12 items-center justify-center whitespace-nowrap px-3 text-base font-bold",
                "focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-ring",
                active ? "bg-foreground text-background" : "hover:bg-muted",
                locked && !active && "text-muted-foreground hover:bg-transparent",
              )}
            >
              {/* Only the name is in its own language: the role and state around it are read in the page's. */}
              <span lang={choice.locale}>{choice.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
