/* SYNCED FROM learnable-web — do not edit in this repo.
   Edit src/shared/... in learnable-web and run pnpm sync:ui. */
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Nằm trong shared/ui (không phải lib/) vì cây sync không được import ra ngoài chính nó. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
