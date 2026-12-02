/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { localized } from "@/shared/strings/catalog";
import { en } from "@/shared/strings/en";
import { viVN } from "@/shared/strings/vi-VN";

/**
 * The interface copy in the language the student chose: English until a host
 * calls `setLocale("vi")` (see catalog.ts). The name is historical; it is the
 * catalog every screen reads.
 */
export const vi = localized(en, viVN);
