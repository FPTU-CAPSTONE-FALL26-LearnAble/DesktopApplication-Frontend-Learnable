/**
 * The one string catalog renderer code imports: the copy shared with the web app (synced into
 * `@/shared/strings/en`, never edited here) together with the desktop's own copy (`@shared/strings/desktop`).
 *
 * Synced files (headed "SYNCED FROM learnable-web") keep importing `@/shared/strings/en` directly: they are shared
 * with the web app, which has no desktop catalog.
 */
import { en } from "@/shared/strings/en";
import { desktop } from "@shared/strings/desktop";

/** A desktop namespace must never take a shared one's name, or it would silently replace the web copy. */
type Overlap = Extract<keyof typeof en, keyof typeof desktop>;
const noOverlap: [Overlap] extends [never] ? true : { overlappingNamespace: Overlap } = true;
void noOverlap;

export const strings = { ...en, ...desktop } as const;
export { en };
export * from "@shared/strings/desktop";
