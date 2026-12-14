import type { ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { ArrowRight, ExternalLink, Globe, PencilLine } from "lucide-react";
import { A11ySettingsButton, useReadAloudStartHint } from "@/features/a11y-profile";
import { LanguageSwitch } from "@/lib/i18n/LanguageSwitch";
import { cn } from "@/shared/ui/cn";
import { language, readAloudControl, testDay } from "@/strings";
import { TEST_DAY_PATHS, expectedPath } from "../guard";
import { useTestDayScreen } from "../hooks/useTestDayScreen";
import { useTestDayState } from "../store/testDayStore";

const t = testDay.welcome;

/** The student website. Opened in the system browser: the app never shows other sites itself. */
export const STUDENT_WEBSITE_SIGN_IN_URL = "https://www.learnable.site/student/login";

/**
 * Welcome: the first screen, before TD-01. Two choices only — sign in on the website (system browser), or continue
 * to the exam sign-in in this app. A sign-in restored at start-up skips it and goes straight to its test-day step.
 */
export function WelcomeRoute() {
  const path = useTestDayState(expectedPath);
  const entry = `${t.title}. ${t.lead}`;
  useTestDayScreen({ pageTitle: t.pageTitle, entry, status: t.status, repeat: `${entry} ${t.status}` });
  useReadAloudStartHint();

  if (path !== null && path !== TEST_DAY_PATHS.signIn) return <Navigate to={path} replace />;

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground antialiased">
      <main id="main" className="flex flex-1 flex-col items-center justify-center gap-10 px-12 py-10">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="m-0 text-3xl/snug font-semibold outline-none">{t.title}</h1>
          <p className="m-0 max-w-225 text-base">{t.lead}</p>
        </div>

        <ul
          aria-label={t.choicesLabel}
          className="m-0 grid w-full max-w-[56.25rem] list-none grid-cols-1 gap-6 p-0 md:grid-cols-2"
        >
          <li className="flex">
            <a
              href={STUDENT_WEBSITE_SIGN_IN_URL}
              target="_blank"
              rel="noreferrer"
              aria-labelledby="welcome-website-title"
              aria-describedby="welcome-website-description welcome-website-browser"
              className={choiceClass("secondary")}
            >
              <ChoiceBody
                icon={<Globe />}
                titleId="welcome-website-title"
                title={t.website.title}
                trailing={<ExternalLink />}
              >
                <span id="welcome-website-description">{t.website.description}</span>
                <span id="welcome-website-browser" className="sr-only">{t.website.opensBrowser}</span>
              </ChoiceBody>
            </a>
          </li>
          <li className="flex">
            <Link
              to={TEST_DAY_PATHS.signIn}
              aria-labelledby="welcome-exam-title"
              aria-describedby="welcome-exam-description"
              className={choiceClass("primary")}
            >
              <ChoiceBody icon={<PencilLine />} titleId="welcome-exam-title" title={t.exam.title} trailing={<ArrowRight />}>
                <span id="welcome-exam-description">{t.exam.description}</span>
              </ChoiceBody>
            </Link>
          </li>
        </ul>
      </main>

      <footer className="flex min-h-24 shrink-0 items-center justify-end gap-6 border-t-2 border-input-border px-8 py-4">
        <p className="m-0 text-base text-muted-foreground">{readAloudControl.hint} {language.hint}</p>
        <LanguageSwitch />
        <A11ySettingsButton />
      </footer>
    </div>
  );
}

/** A whole-tile target: large enough to find by touch or with low vision, and grows with the text size (em). */
function choiceClass(tone: "primary" | "secondary") {
  return cn(
    "flex w-full min-h-[11em] flex-col gap-4 rounded-lg border-2 p-[1.75em] text-left no-underline transition-colors",
    "outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
    "[&_svg]:size-[1.75em] [&_svg]:shrink-0",
    tone === "primary"
      ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
      : "border-input-border bg-secondary text-secondary-foreground hover:bg-secondary/80",
  );
}

function ChoiceBody({
  icon,
  titleId,
  title,
  trailing,
  children,
}: {
  icon: ReactNode;
  titleId: string;
  title: string;
  trailing: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <span aria-hidden className="flex items-center justify-between">
        {icon}
        {trailing}
      </span>
      <span id={titleId} className="text-2xl/snug font-semibold">{title}</span>
      <span className="text-base">{children}</span>
    </>
  );
}
