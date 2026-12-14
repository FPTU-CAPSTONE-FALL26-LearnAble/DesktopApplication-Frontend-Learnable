import { z } from "zod";

/**
 * GET /me/shortcuts (any signed-in user): the student's own exam keyboard shortcuts, set on the web (FR-52). The
 * backend's UserShortcutResponseModel is the reference. Only what the desktop honours is read; ids, dates and ETags
 * are dropped with any unknown field (ADR 0012). Codes stay open strings: one the desktop does not know is skipped,
 * never a reason to refuse the whole list.
 */
export const userShortcutSchema = z.object({
  actionCode: z.string(),
  /** Normalised by the backend: modifiers in the order Ctrl, Alt, Shift, Meta, then one KeyboardEvent.code. */
  keyCombination: z.string(),
  isEnabled: z.boolean(),
});
export type UserShortcut = z.infer<typeof userShortcutSchema>;

/** A row the desktop cannot read is left out on its own, so one bad row never costs the student the others. */
export const userShortcutListSchema = z.array(z.unknown()).transform((rows) =>
  rows.flatMap((row) => {
    const parsed = userShortcutSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  }),
);
