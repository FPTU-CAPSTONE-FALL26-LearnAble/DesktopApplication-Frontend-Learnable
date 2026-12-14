/**
 * The one string catalog renderer code imports: the copy shared with the web app (synced into
 * `@/shared/strings/`, never edited here) together with the desktop's own copy (`@shared/strings/desktop`).
 *
 * Both follow the interface language: `setLocale()` (synced `catalog.ts`) rewrites every namespace in place, so
 * `import { testDay as t } from "@/strings"` read at the top of a module stays current. Copy a string out of a
 * namespace only inside a function or component, never at module level, or it keeps the language it was read in.
 *
 * Synced files (headed "SYNCED FROM learnable-web") keep importing `@/shared/strings/vi` directly: they are shared
 * with the web app, which has no desktop catalog.
 */
import { localized } from "@/shared/strings/catalog";
import { en } from "@/shared/strings/en";
import { vi } from "@/shared/strings/vi";
import { desktop as desktopEn } from "@shared/strings/desktop";
import { desktopVi } from "@shared/strings/desktop.vi";

/** A desktop namespace must never take a shared one's name, or it would silently replace the web copy. */
type Overlap = Extract<keyof typeof en, keyof typeof desktopEn>;
const noOverlap: [Overlap] extends [never] ? true : { overlappingNamespace: Overlap } = true;
void noOverlap;

/** The desktop's own copy, in the interface language. */
export const desktop = localized(desktopEn, desktopVi);

export const strings = { ...vi, ...desktop } as const;

export const {
  testDay, deviceCheck, examPlayer, accessibilityPanel, boot, preflight, examEntry, suspension, signInAgain,
  serviceConnectivity, blockedResource, demoRecovery, readAloud, readAloudControl, deviceProtection, language,
} = desktop;
