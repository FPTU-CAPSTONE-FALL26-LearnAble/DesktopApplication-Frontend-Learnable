import type { EntryStatus } from "@shared/domain/entry-status";
import { testDay } from "@/strings";
import { formatTime } from "./format";

const m = testDay.entryMessages;

/**
 * English copy for the exam service's entry status, chosen by its `messageCode` (its `announcementText` is Vietnamese
 * and is never shown). Null when the code is unknown: the screen then uses its own wording.
 *
 * `shiftStart` tells "too early" from "too late" for EXAM_ENTRY_CLOSED, which the exam service uses for both.
 */
export function entryMessage(status: EntryStatus | null | undefined, shiftStart?: string): string | null {
  if (!status) return null;
  if (status.messageCode === "EXAM_ENTRY_CLOSED") {
    const now = Date.parse(status.serverTime);
    const start = shiftStart ? Date.parse(shiftStart) : NaN;
    return now < start ? m.entryNotYet(formatTime(start)) : m.entryClosed;
  }
  const copy = (m as Record<string, unknown>)[status.messageCode];
  return typeof copy === "string" ? copy : null;
}
